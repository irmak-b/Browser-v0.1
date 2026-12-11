import { randomUUID } from 'node:crypto';
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { isTrustedCaller } from '../browser/policy';
import {
  createMasterKeyRecord,
  decryptSecret,
  encryptSecret,
  formatPasswordHint,
  generateStrongPassword,
  verifyMasterKey,
  type EncryptedPayload,
  type MasterPasswordRecord,
} from './vault';

export interface VaultEntryView {
  id: string;
  label: string;
  hint: string;
}

interface StoredVaultEntry {
  id: string;
  label: string;
  hint: string;
  payload: EncryptedPayload;
}

const VAULT_CHANNELS = [
  'vault:status',
  'vault:setupMaster',
  'vault:list',
  'vault:add',
  'vault:reveal',
  'vault:delete',
  'vault:generateAndSave',
] as const;

let masterRecord: MasterPasswordRecord | null = null;
const entries: StoredVaultEntry[] = [];

export function registerVaultIpc(window: BrowserWindow, development: boolean, getActiveWebContents?: () => WebContents | null): () => void {
  function authorize(event: IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (
      !frame ||
      window.isDestroyed() ||
      event.sender.isDestroyed() ||
      !isTrustedCaller(
        window.webContents.id,
        event.sender.id,
        frame === window.webContents.mainFrame,
        frame.url,
        development,
      )
    ) {
      throw new Error('UNAUTHORIZED_VAULT_CALLER');
    }
  }

  for (const channel of VAULT_CHANNELS) {
    ipcMain.removeHandler(channel);
  }

  ipcMain.handle('vault:status', (event) => {
    authorize(event);
    return { hasMaster: masterRecord !== null };
  });

  ipcMain.handle('vault:setupMaster', (event, masterKey: string) => {
    authorize(event);
    if (masterRecord) {
      throw new Error('MASTER_ALREADY_SET');
    }
    masterRecord = createMasterKeyRecord(String(masterKey ?? ''));
    return { hasMaster: true };
  });

  ipcMain.handle('vault:list', (event): VaultEntryView[] => {
    authorize(event);
    return entries.map(({ id, label, hint }) => ({ id, label, hint }));
  });

  ipcMain.handle(
    'vault:add',
    (event, input: { label: string; secret: string; masterKey: string }): VaultEntryView => {
      authorize(event);
      if (!masterRecord || !verifyMasterKey(input.masterKey, masterRecord)) {
        throw new Error('INVALID_MASTER_KEY');
      }

      const label = String(input.label ?? '').trim();
      const secret = String(input.secret ?? '');
      if (!label || !secret) {
        throw new Error('INVALID_ENTRY');
      }

      const payload = encryptSecret(secret, input.masterKey);
      const hint = formatPasswordHint(secret);
      const entry: StoredVaultEntry = {
        id: randomUUID(),
        label,
        hint,
        payload,
      };
      entries.unshift(entry);
      return { id: entry.id, label: entry.label, hint: entry.hint };
    },
  );

  ipcMain.handle(
    'vault:reveal',
    (event, input: { id: string; masterKey: string }): { secret: string } => {
      authorize(event);
      if (!masterRecord || !verifyMasterKey(input.masterKey, masterRecord)) {
        throw new Error('INVALID_MASTER_KEY');
      }

      const found = entries.find((item) => item.id === input.id);
      if (!found) {
        throw new Error('ENTRY_NOT_FOUND');
      }

      return { secret: decryptSecret(found.payload, input.masterKey) };
  },
);

ipcMain.handle(
  'vault:delete',
  (event, input: { id: string; masterKey: string }): { deleted: boolean } => {
    authorize(event);
    if (!masterRecord || !verifyMasterKey(input.masterKey, masterRecord)) {
      throw new Error('INVALID_MASTER_KEY');
    }

    const id = String(input?.id ?? '').trim();
    const index = entries.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('ENTRY_NOT_FOUND');
    }
    entries.splice(index, 1);
    return { deleted: true };
  },
);
ipcMain.handle(
  'vault:generateAndSave',
  async (
    event,
    input: { masterKey: string },
  ): Promise<{ id: string; label: string; hint: string; password: string }> => {
    authorize(event);
    if (!masterRecord || !verifyMasterKey(input.masterKey, masterRecord)) {
      throw new Error('INVALID_MASTER_KEY');
    }

    const activeWc = getActiveWebContents?.();
    if (!activeWc || activeWc.isDestroyed()) {
      throw new Error('NO_ACTIVE_TAB');
    }

    const password = generateStrongPassword(16);

    const hostname: string = await activeWc.executeJavaScript(
      `(() => {
        const passInput = document.querySelector('input[type="password"]');
        if (passInput) {
          passInput.focus();
          passInput.value = ${JSON.stringify(password)};
          passInput.dispatchEvent(new Event('input', { bubbles: true }));
          passInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return window.location.hostname || 'site';
      })()`,
      true,
    );

    const label = String(hostname || 'site').trim().slice(0, 80);
    const payload = encryptSecret(password, input.masterKey);
    const entry: StoredVaultEntry = {
      id: randomUUID(),
      label,
      hint: formatPasswordHint(password),
      payload,
    };
    entries.unshift(entry);

    return {
      id: entry.id,
      label: entry.label,
      hint: entry.hint,
      password,
    };
  },
);
  return () => {
    for (const channel of VAULT_CHANNELS) {
      ipcMain.removeHandler(channel);
    }
  };
}
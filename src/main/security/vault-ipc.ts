import { randomUUID } from 'node:crypto';
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { isTrustedCaller } from '../browser/policy';
import {
  createMasterKeyRecord,
  decryptSecret,
  encryptSecret,
  formatPasswordHint,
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
] as const;

let masterRecord: MasterPasswordRecord | null = null;
const entries: StoredVaultEntry[] = [];

export function registerVaultIpc(window: BrowserWindow, development: boolean): () => void {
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

  return () => {
    for (const channel of VAULT_CHANNELS) {
      ipcMain.removeHandler(channel);
    }
  };
}
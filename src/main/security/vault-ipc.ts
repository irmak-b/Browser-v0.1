import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { BrowserFault, type PasswordGenerationOptions } from '../../shared/contracts';
import { isTrustedCaller } from '../browser/policy';
import type { SyncAccount } from '../browser/account';
import {
  createMasterKeyRecord,
  decryptSecret,
  encryptSecret,
  formatPasswordHint,
  generateStrongPassword,
  verifyMasterKey,
} from './vault';

export interface VaultEntryView {
  id: string;
  label: string;
  hint: string;
}

const VAULT_CHANNELS = [
  'vault:status',
  'vault:unlock',
  'vault:setupMaster',
  'vault:list',
  'vault:add',
  'vault:reveal',
  'vault:delete',
  'vault:generate',
  'vault:generateAndFill',
] as const;

const PASSWORD_OPTION_KEYS = ['length', 'uppercase', 'lowercase', 'numbers', 'symbols'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPasswordGenerationOptions(value: unknown): value is PasswordGenerationOptions {
  return isRecord(value)
    && Object.keys(value).length === PASSWORD_OPTION_KEYS.length
    && PASSWORD_OPTION_KEYS.every(key => Object.hasOwn(value, key))
    && typeof value.length === 'number' && Number.isInteger(value.length) && value.length >= 8 && value.length <= 64
    && typeof value.uppercase === 'boolean' && typeof value.lowercase === 'boolean'
    && typeof value.numbers === 'boolean' && typeof value.symbols === 'boolean'
    && [value.uppercase, value.lowercase, value.numbers, value.symbols].filter(Boolean).length <= value.length
    && [value.uppercase, value.lowercase, value.numbers, value.symbols].some(Boolean);
}

export function registerVaultIpc(
  window: BrowserWindow,
  development: boolean,
  account: SyncAccount,
  getActiveWebContents?: () => WebContents | null,
): () => void {
  function authorize(event: IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (!frame || window.isDestroyed() || event.sender.isDestroyed()
      || !isTrustedCaller(window.webContents.id, event.sender.id, frame === window.webContents.mainFrame,
        frame.url, development)) {
      throw new BrowserFault('UNAUTHORIZED', 'Parola kasası çağrısının kaynağı yetkili değil.');
    }
  }

  function requireMasterKey(value: unknown): string {
    if (typeof value !== 'string' || value.length < 6 || Buffer.byteLength(value, 'utf8') > 512) {
      throw new BrowserFault('INVALID_INPUT', 'Master Key en az 6 karakter ve en fazla 512 bayt olmalı.');
    }
    return value;
  }

  async function getState() {
    const epoch = account.epoch;
    const state = await account.vaultState();
    if (account.epoch !== epoch) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
    return { epoch, state };
  }

  async function verifyMaster(masterKey: string) {
    const { epoch, state } = await getState();
    if (!state.masterRecord) throw new BrowserFault('INVALID_INPUT', 'Önce bu hesap için Master Key belirleyin.');
    if (!verifyMasterKey(masterKey, state.masterRecord)) throw new BrowserFault('INVALID_INPUT', 'Master Key yanlış.');
    return { epoch, state };
  }

  function ensureAccountEpoch(epoch: number) {
    if (account.epoch !== epoch) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
  }

  for (const channel of VAULT_CHANNELS) ipcMain.removeHandler(channel);

  ipcMain.handle('vault:status', async event => {
    authorize(event);
    const { state } = await getState();
    return { hasMaster: state.masterRecord !== null };
  });

  ipcMain.handle('vault:unlock', async (event, input: unknown) => {
    authorize(event);
    const masterKey = requireMasterKey(input);
    const { state } = await getState();
    if (!state.masterRecord || !verifyMasterKey(masterKey, state.masterRecord)) {
      throw new BrowserFault('INVALID_INPUT', 'Master Key yanlış veya bu hesap için ayarlanmamış.');
    }
    return { unlocked: true };
  });

  ipcMain.handle('vault:setupMaster', async (event, input: unknown) => {
    authorize(event);
    const masterKey = requireMasterKey(input);
    const { epoch, state } = await getState();
    if (state.masterRecord) throw new BrowserFault('INVALID_INPUT', 'Bu hesapta Master Key zaten ayarlanmış.');
    const record = createMasterKeyRecord(masterKey);
    ensureAccountEpoch(epoch);
    await account.setupVaultMaster(record);
    ensureAccountEpoch(epoch);
    return { hasMaster: true };
  });

  ipcMain.handle('vault:list', async event => {
    authorize(event);
    const { state } = await getState();
    return state.entries.map(({ id, label, hint }) => ({ id, label, hint }));
  });

  ipcMain.handle('vault:add', async (event, input: unknown): Promise<VaultEntryView> => {
    authorize(event);
    if (!isRecord(input)) throw new BrowserFault('INVALID_INPUT', 'Parola kaydı geçersiz.');
    const masterKey = requireMasterKey(input.masterKey);
    const { epoch, state } = await verifyMaster(masterKey);
    const label = typeof input.label === 'string' ? input.label.trim() : '';
    const secret = typeof input.secret === 'string' ? input.secret : '';
    if (!label || label.length > 256 || !secret || Buffer.byteLength(secret, 'utf8') > 9000) {
      throw new BrowserFault('INVALID_INPUT', 'Site adı veya parola geçersiz.');
    }
    if (state.entries.length >= 200) throw new BrowserFault('INVALID_INPUT', 'Parola kasası en fazla 200 kayıt tutabilir.');
    const created = await account.addVaultEntry({
      label,
      hint: formatPasswordHint(secret),
      payload: encryptSecret(secret, masterKey),
    });
    ensureAccountEpoch(epoch);
    return created;
  });

  ipcMain.handle('vault:reveal', async (event, input: unknown): Promise<{ secret: string }> => {
    authorize(event);
    if (!isRecord(input) || typeof input.id !== 'string') throw new BrowserFault('INVALID_INPUT', 'Parola kaydı geçersiz.');
    const masterKey = requireMasterKey(input.masterKey);
    const { epoch, state } = await verifyMaster(masterKey);
    const entry = state.entries.find(item => item.id === input.id);
    if (!entry) throw new BrowserFault('INVALID_INPUT', 'Parola kaydı bu hesapta bulunamadı.');
    const secret = decryptSecret(entry.payload, masterKey);
    ensureAccountEpoch(epoch);
    return { secret };
  });

  ipcMain.handle('vault:delete', async (event, input: unknown): Promise<{ deleted: boolean }> => {
    authorize(event);
    if (!isRecord(input) || typeof input.id !== 'string') throw new BrowserFault('INVALID_INPUT', 'Parola kaydı geçersiz.');
    const { epoch } = await verifyMaster(requireMasterKey(input.masterKey));
    ensureAccountEpoch(epoch);
    await account.deleteVaultEntry(input.id);
    ensureAccountEpoch(epoch);
    return { deleted: true };
  });

  ipcMain.handle('vault:generate', (event, input: unknown): { password: string } => {
    authorize(event);
    if (!isPasswordGenerationOptions(input)) {
      throw new BrowserFault('INVALID_INPUT', 'Şifre üretim ayarları geçersiz.');
    }
    return { password: generateStrongPassword(input) };
  });

  ipcMain.handle('vault:generateAndFill', async (event, input: unknown): Promise<{ filled: true }> => {
    authorize(event);
    if (!isPasswordGenerationOptions(input)) {
      throw new BrowserFault('INVALID_INPUT', 'Şifre üretim ayarları geçersiz.');
    }
    const activeWc = getActiveWebContents?.();
    if (!activeWc || activeWc.isDestroyed()) throw new BrowserFault('INVALID_INPUT', 'Aktif sekme bulunamadı.');
    if (URL.parse(activeWc.getURL())?.protocol !== 'https:') {
      throw new BrowserFault('INVALID_INPUT', 'Otomatik parola yalnızca güvenli web sayfalarındaki yeni hesap formlarında kullanılabilir.');
    }
    const password = generateStrongPassword(input);
    const filled: boolean = await activeWc.executeJavaScript(
      `(() => {
        const fields = Array.from(document.querySelectorAll('input[type="password"]'))
          .filter(field => !field.disabled && !field.readOnly && field.getClientRects().length > 0
            && getComputedStyle(field).visibility === 'visible'
            && field.autocomplete.toLowerCase().split(/\\s+/).includes('new-password'));
        const targets = fields;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) {
          for (const field of targets) {
            field.focus();
            setter.call(field, ${JSON.stringify(password)});
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        return !!setter && targets.length > 0;
      })()`,
      true,
    );
    if (!filled) {
      throw new BrowserFault('INVALID_INPUT', 'Otomatik parola yalnızca yeni parola alanı olan hesap oluşturma formunda kullanılabilir.');
    }
    return { filled: true };
  });

  return () => {
    for (const channel of VAULT_CHANNELS) ipcMain.removeHandler(channel);
  };
}

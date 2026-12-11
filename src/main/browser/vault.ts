import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { BrowserFault, type DevelopmentIdentity, type VaultRecord, type VaultState } from '../../shared/contracts';

interface Entry extends VaultRecord { sealed: string }
interface Cipher {
  available(): boolean;
  encrypt(text: string): Promise<Buffer>;
  decrypt(ciphertext: Buffer): Promise<string>;
}

export class CredentialVault {
  private pending = Promise.resolve();

  constructor(private readonly directory: string, private readonly cipher: Cipher) {}
  get available() { return this.cipher.available(); }
  flush() { return this.pending; }
  seal(secret: string) { return this.cipher.encrypt(secret).then(bytes => bytes.toString('base64')); }

  list(identity: DevelopmentIdentity): Promise<VaultState> {
    return this.enqueue(async () => ({ available: this.available, records: this.available
      ? (await this.read(identity)).map(({ id, origin, username }) => ({ id, origin, username })) : [] }));
  }

  save(identity: DevelopmentIdentity, origin: string, username: string, sealed: string) {
    return this.enqueue(async () => {
      const entries = await this.read(identity);
      const existing = entries.find(item => item.origin === origin && item.username === username);
      if (!existing && entries.length >= 200) throw new BrowserFault('INVALID_INPUT', 'Parola kasası dolu.');
      const next = { id: existing?.id ?? randomUUID(), origin, username, sealed };
      await this.write(identity, [next, ...entries.filter(item => item.id !== next.id)]);
    });
  }

  isSame(identity: DevelopmentIdentity, origin: string, username: string, sealed: string) {
    return this.enqueue(async () => {
      const entry = (await this.read(identity)).find(item => item.origin === origin && item.username === username);
      if (!entry) return false;
      return await this.cipher.decrypt(Buffer.from(entry.sealed, 'base64')) === await this.cipher.decrypt(Buffer.from(sealed, 'base64'));
    });
  }

  secret(identity: DevelopmentIdentity, id: string) {
    return this.enqueue(async () => {
      const entry = (await this.read(identity)).find(item => item.id === id);
      if (!entry) throw new BrowserFault('INVALID_INPUT', 'Parola kaydı bulunamadı.');
      return this.cipher.decrypt(Buffer.from(entry.sealed, 'base64'));
    });
  }

  async remove(identity: DevelopmentIdentity, id: string) {
    await this.enqueue(async () => {
      const entries = await this.read(identity);
      const remaining = entries.filter(entry => entry.id !== id);
      if (remaining.length === entries.length) throw new BrowserFault('INVALID_INPUT', 'Parola kaydı bulunamadı.');
      await this.write(identity, remaining);
    });
    return this.list(identity);
  }

  private enqueue<T>(operation: () => Promise<T>) {
    const result = this.pending.then(operation);
    this.pending = result.then(() => {}, () => {});
    return result;
  }

  private path(identity: DevelopmentIdentity) { return join(this.directory, `${identity}.sealed`); }

  private async read(identity: DevelopmentIdentity): Promise<Entry[]> {
    if (!this.available) throw new BrowserFault('POLICY_BLOCKED', 'Cihazda güvenli parola deposu kullanılamıyor.');
    try {
      const file = await open(this.path(identity), 'r');
      try {
        if ((await file.stat()).size > 4_000_000) throw new Error('vault capacity');
        const entries: unknown = JSON.parse(await this.cipher.decrypt(await file.readFile()));
        if (!Array.isArray(entries) || entries.length > 200 || entries.some(entry => !validEntry(entry))
          || new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error('invalid vault');
        return entries;
      } finally { await file.close(); }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new BrowserFault('INTERNAL_ERROR', 'Şifreli kasa açılamadı.');
    }
  }

  private async write(identity: DevelopmentIdentity, entries: Entry[]) {
    const temp = join(this.directory, `${randomUUID()}.tmp`);
    const bytes = await this.cipher.encrypt(JSON.stringify(entries));
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const file = await open(temp, 'wx', 0o600);
      try { await file.writeFile(bytes); await file.sync(); }
      finally { await file.close(); }
      await rename(temp, this.path(identity));
    } finally { await rm(temp, { force: true }).catch(() => undefined); }
  }
}

function validEntry(entry: unknown): entry is Entry {
  const item = entry as Entry | null;
  return !!item && typeof item.id === 'string' && /^[0-9a-f-]{36}$/.test(item.id)
    && typeof item.origin === 'string' && item.origin.length <= 512 && item.origin.startsWith('https://')
    && URL.parse(item.origin)?.origin === item.origin && typeof item.username === 'string' && item.username.length <= 254
    && typeof item.sealed === 'string' && item.sealed.length <= 12_000 && /^[A-Za-z0-9+/]+=*$/.test(item.sealed);
}

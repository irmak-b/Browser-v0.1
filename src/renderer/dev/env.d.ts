import type { BrowserApi } from '../../shared/contracts';

export interface VaultApi {
  status(): Promise<{ hasMaster: boolean }>;
  setupMaster(masterKey: string): Promise<{ hasMaster: boolean }>;
  list(): Promise<Array<{ id: string; label: string; hint: string }>>;
  add(input: {
    label: string;
    secret: string;
    masterKey: string;
  }): Promise<{ id: string; label: string; hint: string }>;
  reveal(input: { id: string; masterKey: string }): Promise<{ secret: string }>;
 delete(input: { id: string; masterKey: string }): Promise<{ deleted: boolean }>;
 generateAndSave: (masterKey: string) => Promise<{ id: string; label: string; hint: string; password: string }>;
}

declare global {
  interface Window {
    browser: BrowserApi;
    vault: VaultApi;
  }
}
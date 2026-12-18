import { contextBridge, ipcRenderer } from 'electron';
import type { PersonaPreference } from '../shared/character';
import type { MascotConversation, MascotPlacement, MascotPopupApi } from '../shared/mascot';
import { CHANNEL, type BookmarkDraft, type BrowserApi, type BrowserSnapshot, type DevelopmentHistoryMode, type DevelopmentIdentity, type DownloadEvent, type PasswordGenerationOptions, type ViewportRequest } from '../shared/contracts';

const api: BrowserApi = Object.freeze<BrowserApi>({
  setMascotPopup: request => ipcRenderer.invoke(CHANNEL.setMascotPopup, request),
  onMascotPopupClosed(callback: () => void) {
    ipcRenderer.on(CHANNEL.mascotPopupClosed, callbackGuard);
    function callbackGuard() { callback(); }
    return () => { ipcRenderer.removeListener(CHANNEL.mascotPopupClosed, callbackGuard); };
  },
  getPersona: () => ipcRenderer.invoke(CHANNEL.getPersona),
  savePersona: (preference: PersonaPreference) => ipcRenderer.invoke(CHANNEL.savePersona, { preference }),
  listBookmarks: (contextEpoch: string) => ipcRenderer.invoke(CHANNEL.listBookmarks, { contextEpoch }),
  saveBookmark: (contextEpoch: string, draft: BookmarkDraft, id?: string) => ipcRenderer.invoke(CHANNEL.saveBookmark, { contextEpoch, draft, id }),
  removeBookmark: (contextEpoch: string, id: string) => ipcRenderer.invoke(CHANNEL.removeBookmark, { contextEpoch, id }),
  addStarterBookmarks: (contextEpoch, persona) => ipcRenderer.invoke(CHANNEL.addStarterBookmarks, { contextEpoch, persona }),
  getAccount: () => ipcRenderer.invoke(CHANNEL.accountState),
  onAccountChanged(callback) {
    const listener = () => callback();
    ipcRenderer.on(CHANNEL.accountChanged, listener);
    return () => { ipcRenderer.removeListener(CHANNEL.accountChanged, listener); };
  },
  enterAccount: (email, password, signup) => ipcRenderer.invoke(CHANNEL.accountEnter, { email, password, signup }),
  leaveAccount: () => ipcRenderer.invoke(CHANNEL.accountExit),
  listAccountHistory: () => ipcRenderer.invoke(CHANNEL.accountHistory),
  setAccountHistory: enabled => ipcRenderer.invoke(CHANNEL.accountHistoryEnable, enabled),
  retryAccountHistory: () => ipcRenderer.invoke(CHANNEL.accountHistoryRetry),
  clearAccountHistory: () => ipcRenderer.invoke(CHANNEL.accountHistoryClear),
  listVault: contextEpoch => ipcRenderer.invoke(CHANNEL.vaultList, { contextEpoch }),
  copyVault: (contextEpoch, id) => ipcRenderer.invoke(CHANNEL.vaultCopy, { contextEpoch, id }),
  removeVault: (contextEpoch, id) => ipcRenderer.invoke(CHANNEL.vaultRemove, { contextEpoch, id }),
  resolvePopup: (tabId: string, requestId: string, action: 'open-once' | 'allow-site' | 'dismiss') => ipcRenderer.invoke(CHANNEL.resolvePopup, { tabId, requestId, action }),
  resetPopupPermission: (tabId: string) => ipcRenderer.invoke(CHANNEL.resetPopupPermission, { tabId }),
  setTabMuted: (tabId: string, muted: boolean) => ipcRenderer.invoke(CHANNEL.tabMuted, { tabId, muted }),
  restoreClosedTab: () => ipcRenderer.invoke(CHANNEL.restoreClosedTab),
  forceCloseUnresponsive: (tabId: string) => ipcRenderer.invoke(CHANNEL.forceCloseUnresponsive, { tabId }),
  openFind: (tabId: string) => ipcRenderer.invoke(CHANNEL.openFind, { tabId }),
  findInPage: (tabId: string, text: string, direction: import('../shared/contracts').FindDirection) => ipcRenderer.invoke(CHANNEL.findInPage, { tabId, text, direction }),
  closeFind: (tabId: string) => ipcRenderer.invoke(CHANNEL.closeFind, { tabId }),
  zoom: (tabId: string, direction: import('../shared/contracts').ZoomDirection) => ipcRenderer.invoke(CHANNEL.zoom, { tabId, direction }),
  onFocusFind(callback: () => void) {
    const listener = () => callback();
    ipcRenderer.on(CHANNEL.focusFind, listener);
    return () => { ipcRenderer.removeListener(CHANNEL.focusFind, listener); };
  },
  resetSitePermissions: (tabId: string) => ipcRenderer.invoke(CHANNEL.resetSitePermissions, { tabId }),
  exitFullscreen: () => ipcRenderer.invoke(CHANNEL.exitFullscreen),
  setAdBlocking:(tabId:string,enabled:boolean)=>ipcRenderer.invoke(CHANNEL.adBlocking,{tabId,enabled}),
  getResources:()=>ipcRenderer.invoke(CHANNEL.resources),
  setTabKeepAwake: (tabId: string, keepAwake: boolean) => ipcRenderer.invoke(CHANNEL.keepAwake, { tabId, keepAwake }),
  getState: () => ipcRenderer.invoke(CHANNEL.getState),
  getTabFavicon: (tabId, revision) => ipcRenderer.invoke(CHANNEL.getTabFavicon, { tabId, revision }),
  openTab: (input?: string) => ipcRenderer.invoke(CHANNEL.openTab, { input }),
  navigate: (tabId: string, input: string) => ipcRenderer.invoke(CHANNEL.navigate, { tabId, input }),
  activateTab: (tabId: string) => ipcRenderer.invoke(CHANNEL.activateTab, { tabId }),
  closeTab: (tabId: string) => ipcRenderer.invoke(CHANNEL.closeTab, { tabId }),
  goBack: (tabId: string) => ipcRenderer.invoke(CHANNEL.goBack, { tabId }),
  goForward: (tabId: string) => ipcRenderer.invoke(CHANNEL.goForward, { tabId }),
  reload: (tabId: string) => ipcRenderer.invoke(CHANNEL.reload, { tabId }),
  stop: (tabId: string) => ipcRenderer.invoke(CHANNEL.stop, { tabId }),
  switchDevelopmentIdentity: (identity: DevelopmentIdentity) => ipcRenderer.invoke(CHANNEL.switchIdentity, { identity }),
  setThemePreference: preference => ipcRenderer.invoke(CHANNEL.setThemePreference, { preference }),
  approveDownload: (downloadId: string) => ipcRenderer.invoke(CHANNEL.approveDownload, { downloadId }),
  cancelDownload: (downloadId: string) => ipcRenderer.invoke(CHANNEL.cancelDownload, { downloadId }),
  setDevelopmentHistoryMode: (mode: DevelopmentHistoryMode) => ipcRenderer.invoke(CHANNEL.historyMode, { mode }),
  retryHistory: () => ipcRenderer.invoke(CHANNEL.retryHistory),
  onDownloadChanged(callback: (event: DownloadEvent) => void) {
    const listener = (_event: Electron.IpcRendererEvent, event: DownloadEvent) => callback(event);
    ipcRenderer.on(CHANNEL.download, listener);
    return () => { ipcRenderer.removeListener(CHANNEL.download, listener); };
  },
  setViewport: (request: ViewportRequest) => ipcRenderer.invoke(CHANNEL.viewport, request),
  onStateChanged(callback: (state: BrowserSnapshot) => void) {
    const listener = (_event: Electron.IpcRendererEvent, state: BrowserSnapshot) => callback(state);
    ipcRenderer.on(CHANNEL.state, listener);
    return () => { ipcRenderer.removeListener(CHANNEL.state, listener); };
  },
  onFocusAddress(callback: () => void) {
    const listener = () => callback();
    ipcRenderer.on(CHANNEL.focusAddress, listener);
    return () => { ipcRenderer.removeListener(CHANNEL.focusAddress, listener); };
  },
});
const vaultApi = Object.freeze({
  status: (): Promise<{ hasMaster: boolean }> => ipcRenderer.invoke('vault:status'),
  unlock: (masterKey: string): Promise<{ unlocked: boolean }> => ipcRenderer.invoke('vault:unlock', masterKey),
  setupMaster: (masterKey: string): Promise<{ hasMaster: boolean }> =>
    ipcRenderer.invoke('vault:setupMaster', masterKey),
  list: (): Promise<Array<{ id: string; label: string; hint: string }>> =>
    ipcRenderer.invoke('vault:list'),
  add: (input: {
    label: string;
    secret: string;
    masterKey: string;
  }): Promise<{ id: string; label: string; hint: string }> => ipcRenderer.invoke('vault:add', input),
  reveal: (input: { id: string; masterKey: string }): Promise<{ secret: string }> =>
    ipcRenderer.invoke('vault:reveal', input),
  delete: (input: { id: string; masterKey: string }): Promise<{ deleted: boolean }> =>
    ipcRenderer.invoke('vault:delete', input),
  generate: (options: PasswordGenerationOptions): Promise<{ password: string }> =>
    ipcRenderer.invoke('vault:generate', options),
  generateAndFill: (options: PasswordGenerationOptions): Promise<{ filled: true }> =>
    ipcRenderer.invoke('vault:generateAndFill', options),
});

if (location.pathname === '/mascot.html') {
  const popup: MascotPopupApi = {
    appearance: () => ipcRenderer.invoke(CHANNEL.mascotAppearance),
    onPlacement(callback) {
      const listener = (_event: Electron.IpcRendererEvent, placement: MascotPlacement) => callback(placement);
      ipcRenderer.on(CHANNEL.mascotPlacement, listener);
      return () => { ipcRenderer.removeListener(CHANNEL.mascotPlacement, listener); };
    },
    conversation: () => ipcRenderer.invoke(CHANNEL.mascotConversation),
    onConversation(callback) {
      const listener = (_event: Electron.IpcRendererEvent, conversation: MascotConversation) => callback(conversation);
      ipcRenderer.on(CHANNEL.mascotConversationChanged, listener);
      return () => { ipcRenderer.removeListener(CHANNEL.mascotConversationChanged, listener); };
    },
    askMascot: question => ipcRenderer.invoke(CHANNEL.askMascot, question),
    onMascotProgress(callback) {
      const listener = (_event: Electron.IpcRendererEvent, id: string, text: string) => callback(id, text);
      ipcRenderer.on(CHANNEL.mascotProgress, listener);
      return () => { ipcRenderer.removeListener(CHANNEL.mascotProgress, listener); };
    },
    resetConversation: () => ipcRenderer.invoke(CHANNEL.resetMascotConversation),
    openSource: id => ipcRenderer.invoke(CHANNEL.mascotSource, id),
    close: () => { void ipcRenderer.invoke(CHANNEL.mascotPopupClose).catch(() => undefined); },
  };
  contextBridge.exposeInMainWorld('mascotPopup', Object.freeze(popup));
} else {
  contextBridge.exposeInMainWorld('browser', api);
  contextBridge.exposeInMainWorld('vault', vaultApi);
}

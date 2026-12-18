import { rm } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { clipboard, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { BrowserFault, CHANNEL, exactObject, isThemePreference, parseInput, parseViewport, parseFindRequest, type AccountState, type CommandResult } from '../shared/contracts';
import { BrowserController } from './browser/controller';
import { parseBookmarkDraft, parseBookmarkId, type BookmarkStore } from './browser/bookmarks';
import { isTrustedCaller } from './browser/policy';
import { isPersonaPreference, type PersonaPreference } from '../shared/character';
import { readPersona, writePersona } from './browser/persona';
import { askMascot } from './browser/mascot';
import { MASCOT_HISTORY_LIMIT, MASCOT_QUESTION_LIMIT, type MascotConversation, type MascotMessage, type MascotTurn } from '../shared/mascot';
import { MASCOT_SOURCES, isMascotSourceId } from '../shared/mascot-sources';
import type { MascotPopup } from './browser/mascot-popup';
import type { SyncAccount } from './browser/account';
import type { CredentialVault } from './browser/vault';

export function registerBrowserIpc(window: BrowserWindow, controller: BrowserController, development: boolean, bookmarks: BookmarkStore,
  personaFile: string, bypassPersonaSetup: boolean, mascotPopup: MascotPopup, account: SyncAccount, vault: CredentialVault) {
  const handles = [CHANNEL.getState, CHANNEL.getTabFavicon, CHANNEL.getPersona, CHANNEL.savePersona, CHANNEL.askMascot, CHANNEL.resetMascotConversation,
    CHANNEL.mascotConversation, CHANNEL.openTab, CHANNEL.navigate, CHANNEL.viewport,
    CHANNEL.setMascotPopup, CHANNEL.mascotPopupClose, CHANNEL.mascotAppearance, CHANNEL.mascotSource,
    CHANNEL.activateTab, CHANNEL.closeTab, CHANNEL.goBack, CHANNEL.goForward, CHANNEL.reload, CHANNEL.stop,
    CHANNEL.switchIdentity, CHANNEL.setThemePreference, CHANNEL.approveDownload, CHANNEL.cancelDownload, CHANNEL.historyMode, CHANNEL.retryHistory, CHANNEL.keepAwake,CHANNEL.adBlocking,CHANNEL.resources,CHANNEL.exitFullscreen,CHANNEL.resetSitePermissions,
    CHANNEL.openFind, CHANNEL.findInPage, CHANNEL.closeFind, CHANNEL.zoom, CHANNEL.forceCloseUnresponsive, CHANNEL.restoreClosedTab, CHANNEL.tabMuted, CHANNEL.resolvePopup, CHANNEL.resetPopupPermission,
    CHANNEL.listBookmarks, CHANNEL.saveBookmark, CHANNEL.removeBookmark, CHANNEL.addStarterBookmarks,
    CHANNEL.accountState, CHANNEL.accountEnter, CHANNEL.accountExit, CHANNEL.accountHistory, CHANNEL.accountHistoryEnable,
    CHANNEL.accountHistoryRetry, CHANNEL.accountHistoryClear, CHANNEL.vaultList, CHANNEL.vaultCopy, CHANNEL.vaultRemove];
  let activeMascotRequest: AbortController | undefined;
  let mascotTurns: MascotTurn[] = [];
  let lastStyle: PersonaPreference | undefined;
  let historyStart = 0;
  let mascotPreview = '';
  let mascotEpoch = controller.epoch;
  const unsubscribeAccount = account.onSessionChanged(() => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(CHANNEL.accountChanged);
    historyStart = mascotTurns.length;
    lastStyle = undefined;
  });
  const unsubscribeAccountState = account.onStateChanged(() => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(CHANNEL.accountChanged);
  });
  const mascotConversation = (): MascotConversation => ({ turns: mascotTurns, preview: mascotPreview });
  const publishMascot = () => mascotPopup.notify(CHANNEL.mascotConversationChanged, mascotConversation());
  const clearMascot = () => {
    activeMascotRequest?.abort();
    activeMascotRequest = undefined;
    mascotTurns = [];
    lastStyle = undefined;
    historyStart = 0;
    mascotPreview = '';
    mascotEpoch = controller.epoch;
  };
  const syncMascotContext = () => { if (mascotEpoch !== controller.epoch) clearMascot(); };
  let clipboardSecret: string | undefined;
  let clipboardTimer: ReturnType<typeof setTimeout> | undefined;
  const clearPasswordClipboard = async () => {
    clearTimeout(clipboardTimer);
    const previous = clipboardSecret;
    clipboardSecret = undefined;
    if (previous !== undefined && await clipboard.readText() === previous && clipboardSecret === undefined) await clipboard.clear();
  };
  const localAccount: AccountState = { configured: false, signup: false, email: null, history: false, pending: 0, historyError: false };
  const canUseAccount = () => controller.bookmarkIdentity(controller.epoch) === 'test-a';
  const requireAccountProfile = () => {
    if (!canUseAccount()) throw new BrowserFault('POLICY_BLOCKED', 'Hesap eşitlemesi Test-B profilinde kapalı.');
  };
  // Keep unsynced choices private to this installation and account.
  const pendingFile = () => {
    const email = account.snapshot().email;
    if (!email || !canUseAccount()) return null;
    return personaFile + '.' + createHash('sha256').update(email).digest('hex') + '.pending';
  };
  let pending: { epoch: number; value: PersonaPreference | null } | undefined;
  const currentPersona = async (): Promise<PersonaPreference | null> => {
    const file = pendingFile();
    if (!file) return readPersona(personaFile);
    const epoch = account.epoch;
    if (pending?.epoch === epoch) return pending.value;
    const local = await readPersona(file);
    if (epoch !== account.epoch) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap değişti.');
    if (local) {
      pending = { epoch, value: local };
      return local;
    }
    try { return await account.getPersona(); }
    catch (error) {
      if (account.epoch !== epoch) return null;
      // An older account API may not have a profile endpoint yet.
      pending = { epoch, value: null };
      return null;
    }
  };
  function authorize(event: IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (!frame || window.isDestroyed() || event.sender.isDestroyed()
      || !isTrustedCaller(window.webContents.id, event.sender.id,
        frame === window.webContents.mainFrame, frame.url, development)) {
      throw new BrowserFault('UNAUTHORIZED', 'Çağrı kaynağı yetkili değil.');
    }
  }
  function handle(channel: string, action: (value: unknown, event: IpcMainInvokeEvent) => unknown, popupOnly = false) {
    ipcMain.handle(channel, async (event, value: unknown): Promise<CommandResult<unknown>> => {
      const requestId = randomUUID();
      const contextEpoch = controller.epoch;
      try {
        if (popupOnly) {
          if (!mascotPopup.owns(event)) throw new BrowserFault('UNAUTHORIZED', 'Asistan çağrısı yetkili değil.');
        } else authorize(event);
        const data = await action(value, event);
        if (channel !== CHANNEL.switchIdentity && contextEpoch !== controller.epoch) {
          throw new BrowserFault('OPERATION_CANCELLED', 'Eski bağlamın işlemi iptal edildi.');
        }
        const localOnly = (channel === CHANNEL.getPersona || channel === CHANNEL.savePersona)
          && pending?.epoch === account.epoch && pending.value !== null && canUseAccount();
        return { ...(localOnly ? { localOnly: true } : {}), requestId, contextEpoch: channel === CHANNEL.switchIdentity ? controller.epoch : contextEpoch, ok: true, data };
      } catch (error) {
        return error instanceof BrowserFault
          ? { requestId, contextEpoch, ok: false, errorCode: error.code, message: error.message }
          : { requestId, contextEpoch, ok: false, errorCode: 'INTERNAL_ERROR', message: 'İşlem tamamlanamadı.' };
      }
    });
  }
  handle(CHANNEL.getState, (value) => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    return controller.snapshot();
  });
  handle(CHANNEL.getTabFavicon, value => {
    const { tabId, revision } = exactObject(value, ['tabId', 'revision']);
    if (typeof tabId !== 'string' || !tabId || tabId.length > 64 || typeof revision !== 'number'
      || !Number.isSafeInteger(revision) || revision < 1) throw new BrowserFault('INVALID_INPUT', 'Sekme simgesi isteği geçersiz.');
    return controller.getTabFavicon(tabId, revision);
  });
  handle(CHANNEL.setMascotPopup, value => {
    if (value === null) { mascotPopup.close(); return null; }
    const { anchor } = exactObject(value, ['anchor']);
    let position = null;
    if (anchor !== null) {
      const { x, top, bottom } = exactObject(anchor, ['x', 'top', 'bottom']);
      const coordinate = (number: unknown): number is number => typeof number === 'number' && Number.isInteger(number) && number >= 0 && number <= 32768;
      if (!coordinate(x) || !coordinate(top) || !coordinate(bottom) || bottom < top) throw new BrowserFault('INVALID_INPUT', 'Maskot konumu geçersiz.');
      position = { x, top, bottom };
    }
    if (!mascotPopup.show(position)) throw new BrowserFault('OPERATION_CANCELLED', 'Sohbet kutusu şu anda açılamıyor.');
    return null;
  });
  handle(CHANNEL.mascotAppearance, async () => ({
    persona: await currentPersona() ?? 'default', theme: controller.snapshot().theme, placement: mascotPopup.currentPlacement,
  }), true);
  handle(CHANNEL.mascotPopupClose, () => { mascotPopup.close(); return null; }, true);
  handle(CHANNEL.mascotSource, value => {
    syncMascotContext();
    if (isMascotSourceId(value) && mascotTurns.some(turn => turn.reply?.sourceIds.includes(value))) return controller.open(MASCOT_SOURCES[value].url);
    if (typeof value === 'string' && value.length <= 512 && mascotTurns.some(turn => turn.reply?.webSources?.some(source => source.url === value))) {
      return controller.open(value);
    }
    throw new BrowserFault('INVALID_INPUT', 'Kaynak bağlantısı geçersiz.');
  }, true);
  handle(CHANNEL.mascotConversation, value => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    syncMascotContext();
    return mascotConversation();
  }, true);
  handle(CHANNEL.askMascot, value => {
    if (typeof value !== 'string' || value.length > MASCOT_QUESTION_LIMIT || !value.trim()) {
      throw new BrowserFault('INVALID_INPUT', 'Mesaj içeriği geçersiz.');
    }
    syncMascotContext();
    if (activeMascotRequest) throw new BrowserFault('OPERATION_CANCELLED', 'Asistan bir yanıt hazırlıyor.');
    const question = value.trim();
    const messages: MascotMessage[] = [{ role: 'user', content: question }];
    const turn = { id: randomUUID(), question };
    const index = mascotTurns.length;
    const request = new AbortController();
    const epoch = controller.epoch;
    const isCurrent = () => activeMascotRequest === request && !request.signal.aborted && epoch === controller.epoch;
    activeMascotRequest = request;
    mascotTurns.push(turn);
    publishMascot();
    void (async () => {
      let outcome: MascotTurn;
      try {
        const persona = await currentPersona() ?? 'default';
        if (!isCurrent()) return;
        // Preserve the visible chat, but don't prime the next persona with the prior voice.
        if (lastStyle !== persona) historyStart = index;
        lastStyle = persona;
        for (let i = index - 1; i >= historyStart && messages.length < MASCOT_HISTORY_LIMIT; i--) {
          const previous = mascotTurns[i]!;
          if (previous.reply) messages.unshift({ role: 'user', content: previous.question }, { role: 'assistant', content: previous.reply.text });
        }
        const reply = await askMascot(messages, persona, request.signal, text => {
          if (!isCurrent()) return;
          mascotPreview = text;
          mascotPopup.notify(CHANNEL.mascotProgress, turn.id, text);
        });
        outcome = { ...turn, reply };
      } catch (error) {
        outcome = { ...turn, error: error instanceof BrowserFault ? error.message : 'Asistan bağlantısı kurulamadı.' };
      }
      if (!isCurrent()) return;
      mascotTurns[index] = outcome;
      activeMascotRequest = undefined;
      mascotPreview = '';
      publishMascot();
    })();
    return null;
  }, true);
  handle(CHANNEL.resetMascotConversation, value => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    clearMascot();
    publishMascot();
    return null;
  }, true);
  handle(CHANNEL.getPersona, async value => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    return await currentPersona() ?? (bypassPersonaSetup ? 'default' : null);
  });
  handle(CHANNEL.savePersona, async value => {
    const { preference } = exactObject(value, ['preference']);
    if (!isPersonaPreference(preference)) throw new BrowserFault('INVALID_INPUT', 'Görünüm tercihi geçersiz.');
    const file = pendingFile();
    if (!file) return writePersona(personaFile, preference);
    const epoch = account.epoch;
    try {
      await account.setPersona(preference);
    } catch (error) {
      if (account.epoch !== epoch) throw error;
      await writePersona(file, preference);
      if (account.epoch !== epoch) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap değişti.');
      pending = { epoch, value: preference };
      return preference;
    }
    pending = undefined;
    await rm(file, { force: true });
    return preference;
  });
  handle(CHANNEL.resolvePopup, value => {
    const args = exactObject(value, ['tabId', 'requestId', 'action']);
    if(typeof args.tabId !== 'string' || !args.tabId || args.tabId.length > 64
      || typeof args.requestId !== 'string' || !args.requestId || args.requestId.length > 64
      || !['open-once', 'allow-site', 'dismiss'].includes(args.action as string)) throw new BrowserFault('INVALID_INPUT', 'Popup kararı geçersiz.');
    return controller.resolvePopup(args.tabId, args.requestId, args.action as 'open-once' | 'allow-site' | 'dismiss');
  });
  handle(CHANNEL.openTab, (value) => {
    const args = exactObject(value, ['input']);
    return controller.open(args.input === undefined ? undefined : parseInput(args.input));
  });
  handle(CHANNEL.restoreClosedTab, value => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    return controller.restoreClosedTab();
  });
  const checkBookmarkContext = (contextEpoch: unknown, accountEpoch: number) => {
    controller.bookmarkIdentity(contextEpoch);
    if (account.epoch !== accountEpoch) throw new BrowserFault('OPERATION_CANCELLED', 'Hesap oturumu değişti.');
  };
  const listBookmarks = async (contextEpoch: unknown, accountEpoch = account.epoch) => {
    const identity = controller.bookmarkIdentity(contextEpoch);
    const useCloud = identity === 'test-a' && account.connected;
    const persona = await currentPersona().catch(() => null);
    const local = await bookmarks.list(identity, persona && persona !== 'default' ? persona : undefined);
    checkBookmarkContext(contextEpoch, accountEpoch);
    if (!useCloud) return local;
    const remote = await account.listBookmarks();
    checkBookmarkContext(contextEpoch, accountEpoch);
    return [...remote, ...local.filter(item => item.starterId)];
  };
  handle(CHANNEL.listBookmarks, value => listBookmarks(exactObject(value, ['contextEpoch']).contextEpoch));
  handle(CHANNEL.saveBookmark, async value => {
    const { contextEpoch, draft, id } = exactObject(value, ['contextEpoch', 'draft', 'id']);
    const identity = controller.bookmarkIdentity(contextEpoch);
    const parsed = parseBookmarkDraft(draft);
    const key = id === undefined ? undefined : parseBookmarkId(id);
    if (identity !== 'test-a' || !account.connected) return bookmarks.save(identity, parsed, key);
    const accountEpoch = account.epoch;
    const starter = key && (await bookmarks.list(identity)).some(item => item.id === key && item.starterId);
    checkBookmarkContext(contextEpoch, accountEpoch);
    if (starter) await bookmarks.save(identity, parsed, key);
    else await account.saveBookmark(parsed, key);
    return listBookmarks(contextEpoch, accountEpoch);
  });
  handle(CHANNEL.removeBookmark, async value => {
    const { contextEpoch, id } = exactObject(value, ['contextEpoch', 'id']);
    const identity = controller.bookmarkIdentity(contextEpoch);
    const key = parseBookmarkId(id);
    if (identity !== 'test-a' || !account.connected) return bookmarks.remove(identity, key);
    const accountEpoch = account.epoch;
    const starter = (await bookmarks.list(identity)).some(item => item.id === key && item.starterId);
    checkBookmarkContext(contextEpoch, accountEpoch);
    if (starter) await bookmarks.remove(identity, key);
    else await account.removeBookmark(key);
    return listBookmarks(contextEpoch, accountEpoch);
  });
  handle(CHANNEL.addStarterBookmarks, async value => {
    const { contextEpoch, persona } = exactObject(value, ['contextEpoch', 'persona']);
    if (!isPersonaPreference(persona) || persona === 'default') throw new BrowserFault('INVALID_INPUT', 'Öneriler için bir persona seçin.');
    const identity = controller.bookmarkIdentity(contextEpoch);
    const accountEpoch = account.epoch;
    const useCloud = identity === 'test-a' && account.connected;
    const local = await bookmarks.addStarter(identity, persona);
    checkBookmarkContext(contextEpoch, accountEpoch);
    if (!useCloud) return local;
    const remote = await account.listBookmarks();
    checkBookmarkContext(contextEpoch, accountEpoch);
    return [...remote, ...local.filter(item => item.starterId)];
  });
  handle(CHANNEL.accountState, () => canUseAccount() ? account.state() : localAccount);
  handle(CHANNEL.accountEnter, async value => {
    requireAccountProfile();
    const { email, password, signup } = exactObject(value, ['email', 'password', 'signup']);
    if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string'
      || password.length > 512 || typeof signup !== 'boolean') throw new BrowserFault('INVALID_INPUT', 'Giriş bilgileri geçersiz.');
    const state = await account.enter(email, password, signup);
    return state;
  });
  handle(CHANNEL.accountExit, () => {
    requireAccountProfile();
    return account.exit();
  });
  handle(CHANNEL.accountHistory, () => { requireAccountProfile(); return account.history(); });
  handle(CHANNEL.accountHistoryEnable, value => {
    requireAccountProfile();
    if (typeof value !== 'boolean') throw new BrowserFault('INVALID_INPUT', 'Geçmiş tercihi geçersiz.');
    return account.setHistory(value);
  });
  handle(CHANNEL.accountHistoryRetry, () => { requireAccountProfile(); return account.retryHistory(); });
  handle(CHANNEL.accountHistoryClear, () => { requireAccountProfile(); return account.clearHistory(); });
  handle(CHANNEL.vaultList, value => vault.list(controller.bookmarkIdentity(exactObject(value, ['contextEpoch']).contextEpoch)));
  handle(CHANNEL.vaultRemove, value => {
    const { contextEpoch, id } = exactObject(value, ['contextEpoch', 'id']);
    return vault.remove(controller.bookmarkIdentity(contextEpoch), parseBookmarkId(id));
  });
  handle(CHANNEL.vaultCopy, async value => {
    const { contextEpoch, id } = exactObject(value, ['contextEpoch', 'id']);
    const secret = await vault.secret(controller.bookmarkIdentity(contextEpoch), parseBookmarkId(id));
    controller.bookmarkIdentity(contextEpoch);
    if (!window.isFocused()) throw new BrowserFault('POLICY_BLOCKED', 'Tarayıcı penceresini öne getirin.');
    await clearPasswordClipboard();
    await clipboard.writeText(secret);
    clipboardSecret = secret;
    clipboardTimer = setTimeout(() => { void clearPasswordClipboard().catch(() => undefined); }, 30_000);
    clipboardTimer.unref();
    return null;
  });
  handle(CHANNEL.navigate, (value) => {
    const args = exactObject(value, ['tabId', 'input']);
    if (typeof args.tabId !== 'string' || args.tabId.length > 64) {
      throw new BrowserFault('INVALID_INPUT', 'Sayfa kimliği geçersiz.');
    }
    return controller.navigate(args.tabId, parseInput(args.input));
  });
  handle(CHANNEL.viewport, (value) => controller.setViewport(parseViewport(value)));
  handle(CHANNEL.exitFullscreen, value => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    return controller.exitFullscreen();
  });
  handle(CHANNEL.resources,value=>{if(value!==undefined)throw new BrowserFault('INVALID_INPUT','Bu komut girdi almaz.');return controller.getResources();});
  handle(CHANNEL.findInPage, value => {
    const args = parseFindRequest(value);
    return controller.findInPage(args.tabId, args.text, args.direction);
  });
  handle(CHANNEL.zoom, value => {
    const args = exactObject(value, ['tabId', 'direction']);
    if (typeof args.tabId !== 'string' || !args.tabId || args.tabId.length > 64 || !['in', 'out', 'reset'].includes(args.direction as string)) {
      throw new BrowserFault('INVALID_INPUT', 'Yakınlaştırma isteği geçersiz.');
    }
    return controller.zoom(args.tabId, args.direction as import('../shared/contracts').ZoomDirection);
  });
  handle(CHANNEL.adBlocking,value=>{const args=exactObject(value,['tabId','enabled']);
    if(typeof args.tabId!=='string'||!args.tabId||args.tabId.length>64||typeof args.enabled!=='boolean')throw new BrowserFault('INVALID_INPUT','Reklam tercihi geçersiz.');
    return controller.setAdBlocking(args.tabId,args.enabled);
  });
  handle(CHANNEL.keepAwake, (value) => {
    const args = exactObject(value, ['tabId', 'keepAwake']);
    if (typeof args.tabId !== 'string' || !args.tabId || args.tabId.length > 64 || typeof args.keepAwake !== 'boolean') {
      throw new BrowserFault('INVALID_INPUT', 'Sekme koruma tercihi geçersiz.');
    }
    return controller.setTabKeepAwake(args.tabId, args.keepAwake);
  });
  handle(CHANNEL.tabMuted, value => {
    const args = exactObject(value, ['tabId', 'muted']);
    if (typeof args.tabId !== 'string' || !args.tabId || args.tabId.length > 64 || typeof args.muted !== 'boolean') {
      throw new BrowserFault('INVALID_INPUT', 'Sekme ses tercihi geçersiz.');
    }
    return controller.setTabMuted(args.tabId, args.muted);
  });
  handle(CHANNEL.historyMode, (value) => {
    const args = exactObject(value, ['mode']);
    if (!['normal', 'offline', 'timeout', 'unauthorized', 'forbidden'].includes(args.mode as string)) throw new BrowserFault('INVALID_INPUT', 'Servis denemesi geçersiz.');
    return controller.setHistoryMode(args.mode as import('../shared/contracts').DevelopmentHistoryMode);
  });
  handle(CHANNEL.retryHistory, (value) => {
    if (value !== undefined) throw new BrowserFault('INVALID_INPUT', 'Bu komut girdi almaz.');
    return controller.retryHistory();
  });
  handle(CHANNEL.switchIdentity, async (value) => {
    const args = exactObject(value, ['identity']);
    if (args.identity !== 'test-a' && args.identity !== 'test-b') throw new BrowserFault('INVALID_INPUT', 'Yalnız Test-A/B geliştirme bağlamı seçilebilir.');
    const result = await controller.switchIdentity(args.identity);
    syncMascotContext();
    return result;
  });
  handle(CHANNEL.setThemePreference, value => {
    const { preference } = exactObject(value, ['preference']);
    if (!isThemePreference(preference)) throw new BrowserFault('INVALID_INPUT', 'Tema seçimi geçersiz.');
    return controller.setThemePreference(preference);
  });
  for (const [channel, action] of [
    [CHANNEL.approveDownload, (id: string) => controller.approveDownload(id)],
    [CHANNEL.cancelDownload, (id: string) => controller.cancelDownload(id)],
  ] as const) handle(channel, (value) => {
    const args = exactObject(value, ['downloadId']);
    if (typeof args.downloadId !== 'string' || !args.downloadId || args.downloadId.length > 64) throw new BrowserFault('INVALID_INPUT', 'İndirme kimliği geçersiz.');
    return action(args.downloadId);
  });
  for (const [channel, action] of [
    [CHANNEL.openFind, (id: string) => controller.openFind(id)],
    [CHANNEL.closeFind, (id: string) => controller.closeFind(id)],
    [CHANNEL.resetSitePermissions, (id: string) => controller.resetSitePermissions(id)],
    [CHANNEL.resetPopupPermission, (id: string) => controller.resetPopupPermission(id)],
    [CHANNEL.forceCloseUnresponsive, (id: string) => controller.forceCloseUnresponsive(id)],
    [CHANNEL.activateTab, (id: string) => controller.activate(id)],
    [CHANNEL.closeTab, (id: string) => controller.close(id)],
    [CHANNEL.goBack, (id: string) => controller.goBack(id)],
    [CHANNEL.goForward, (id: string) => controller.goForward(id)],
    [CHANNEL.reload, (id: string) => controller.reload(id)],
    [CHANNEL.stop, (id: string) => controller.stop(id)],
  ] as const) {
    handle(channel, (value) => {
      const args = exactObject(value, ['tabId']);
      if (typeof args.tabId !== 'string' || !args.tabId || args.tabId.length > 64) {
        throw new BrowserFault('INVALID_INPUT', 'Sekme kimliği geçersiz.');
      }
      return action(args.tabId);
    });
  }
  return async () => {
    clearMascot();
    account.dispose();
    unsubscribeAccount();
    unsubscribeAccountState();
    await clearPasswordClipboard().catch(() => undefined);
    mascotPopup.close();
    for (const channel of handles) ipcMain.removeHandler(channel);
  };
}
import { WebContentsView, type BrowserWindow, type IpcMainInvokeEvent, type Session } from 'electron';
import { CHANNEL, DEV_UI_ORIGIN, type Bounds } from '../../shared/contracts';
import type { MascotAnchor, MascotConversation, MascotPlacement } from '../../shared/mascot';
import { SECURE_PREFERENCES } from './preferences';

const WIDTH = 408;
const HEIGHT = 408;
const MARGIN = 8;
const GAP = 2;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function popupLayout(area: Bounds, anchor: MascotAnchor | null) {
  const left = area.x + MARGIN;
  const right = area.x + area.width - MARGIN;
  const top = area.y + MARGIN;
  const bottom = area.y + area.height - MARGIN;
  const width = Math.min(WIDTH, right - left);
  const fullHeight = Math.min(HEIGHT, bottom - top);
  if (!anchor) {
    return { bounds: { x: right - width, y: bottom - fullHeight, width, height: fullHeight }, placement: { edge: 'bottom', tail: width - 42 } as MascotPlacement };
  }

  const x = clamp(anchor.x, left, right);
  const anchorTop = clamp(anchor.top, top, bottom);
  const anchorBottom = clamp(anchor.bottom, anchorTop, bottom);
  const above = anchorTop - top - GAP;
  const below = bottom - anchorBottom - GAP;
  const toLeft = x - left - 42;
  const toRight = right - x - 42;
  if (Math.max(above, below) < 300 && Math.max(toLeft, toRight) >= width) {
    const onLeft = toLeft >= toRight;
    const center = (anchorTop + anchorBottom) / 2;
    const y = clamp(Math.round(center - fullHeight / 2), top, bottom - fullHeight);
    return {
      bounds: { x: onLeft ? x - 42 - width : x + 42, y, width, height: fullHeight },
      placement: { edge: onLeft ? 'right' : 'left', tail: clamp(Math.round(center - y), 28, fullHeight - 28) } as MascotPlacement,
    };
  }

  const onTop = above >= below;
  const height = Math.min(fullHeight, Math.max(220, onTop ? above : below));
  const y = clamp(onTop ? anchorTop - GAP - height : anchorBottom + GAP, top, bottom - height);
  const popupX = clamp(x - width + 44, left, right - width);
  return {
    bounds: { x: popupX, y, width, height },
    placement: { edge: onTop ? 'bottom' : 'top', tail: clamp(x - popupX, 28, width - 28) } as MascotPlacement,
  };
}

export class MascotPopup {
  private view?: WebContentsView;
  private anchor: MascotAnchor | null = null;
  private area?: Bounds;
  private epoch?: string;
  private placement: MascotPlacement = { edge: 'bottom', tail: WIDTH - 42 };
  private allowed = false;
  private loaded = false;
  private readonly url: string;

  constructor(private readonly window: BrowserWindow, private readonly session: Session,
    development: boolean, private readonly preload: string) {
    this.url = development ? `${DEV_UI_ORIGIN}/mascot.html` : 'app://browser/mascot.html';
  }

  get currentPlacement() { return this.placement; }

  notify(...message: [typeof CHANNEL.mascotConversationChanged, MascotConversation] | [typeof CHANNEL.mascotProgress, string, string]) {
    const [channel, ...payload] = message;
    const wc = this.view?.webContents;
    if (wc && !wc.isDestroyed() && wc.mainFrame?.url === this.url) wc.send(channel, ...payload);
  }

  owns(event: IpcMainInvokeEvent) {
    const wc = this.view?.webContents;
    return !!wc && !wc.isDestroyed() && event.sender === wc && event.senderFrame === wc.mainFrame && event.senderFrame?.url === this.url;
  }

  show(anchor: MascotAnchor | null) {
    if (this.window.isDestroyed() || !this.allowed || !this.area) return false;
    this.anchor = anchor;
    if (!this.view) {
      const view = new WebContentsView({ webPreferences: {
        ...SECURE_PREFERENCES, session: this.session, preload: this.preload, navigateOnDragDrop: false,
      } });
      this.view = view;
      const wc = view.webContents;
      view.setBackgroundColor('#00000000');
      view.setVisible(false);
      this.window.contentView.addChildView(view);
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      wc.on('will-frame-navigate', event => event.preventDefault());
      wc.on('will-redirect', event => event.preventDefault());
      wc.on('will-attach-webview', event => event.preventDefault());
      wc.once('render-process-gone', () => { if (this.view === view) this.close(); });
      void wc.loadURL(this.url).then(() => {
        if (this.view !== view || wc.isDestroyed()) return;
        this.loaded = true;
        this.position();
        wc.focus();
      }, () => { if (this.view === view) this.close(); });
    }
    this.position();
    return true;
  }

  align(area: Bounds, available: boolean, epoch: string) {
    this.area = area;
    this.allowed = available && area.width >= 280 && area.height >= 260;
    if (!this.allowed || (this.epoch && this.epoch !== epoch)) this.close();
    this.epoch = epoch;
    this.position();
  }

  private position() {
    const view = this.view;
    if (!view || !this.area || this.window.isDestroyed() || view.webContents.isDestroyed()) return;
    const { bounds, placement } = popupLayout(this.area, this.anchor);
    const current = view.getBounds();
    if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) view.setBounds(bounds);
    const root = this.window.contentView;
    if (root.children.at(-1) !== view) root.addChildView(view);
    if (this.loaded && !view.getVisible()) view.setVisible(true);
    if (this.placement.edge !== placement.edge || this.placement.tail !== placement.tail) {
      this.placement = placement;
      if (this.loaded) view.webContents.send(CHANNEL.mascotPlacement, placement);
    }
  }

  close() {
    const view = this.view;
    if (!view) return;
    this.view = undefined;
    this.loaded = false;
    if (!this.window.isDestroyed()) {
      this.window.contentView.removeChildView(view);
      if (!this.window.webContents.isDestroyed()) this.window.webContents.send(CHANNEL.mascotPopupClosed);
    }
    if (!view.webContents.isDestroyed()) view.webContents.close({ waitForBeforeUnload: false });
  }
}

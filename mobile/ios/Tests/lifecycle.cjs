const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../Sources/BrowserCore/TabLifecycle.swift');
const source = fs.readFileSync(file, 'utf8').match(/private static let documentScript = #"""([\s\S]+?)"""#/)[1];

function fixture(protocol = 'https:', mainFrame = true) {
  class HTMLElement {
    constructor(localName, type = '') { this.localName = localName; this.type = type; }
  }
  class HTMLMediaElement extends HTMLElement {
    constructor(muted = false) { super('video'); this.muted = muted; }
  }
  const listeners = new Map();
  const windowListeners = new Map();
  const media = [];
  const document = {
    activeElement: new HTMLElement('body'),
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type, callback) => {
      if (listeners.get(type) === callback) listeners.delete(type);
    },
    querySelectorAll: selector => selector === 'audio,video' ? media : [],
  };
  const context = vm.createContext({ HTMLElement, HTMLMediaElement, document, location: { protocol },
    queueMicrotask: callback => callback(),
    addEventListener: (type, callback) => windowListeners.set(type, callback) });
  vm.runInContext(mainFrame ? 'window = this; top = this;' : 'window = this; top = {};', context);
  vm.runInContext(source, context);
  return { state: context.browserCoreLifecycle, document, media, listeners, windowListeners, HTMLElement, HTMLMediaElement };
}

const edited = fixture();
assert.equal(edited.state.safeToRelease(), true);
const input = new edited.HTMLElement('input', 'text');
edited.listeners.get('input')({ isTrusted: false, composedPath: () => [input] });
assert.equal(edited.state.safeToRelease(), true);
edited.document.activeElement = input;
assert.equal(edited.state.safeToRelease(), false);
edited.document.activeElement = new edited.HTMLElement('body');
edited.listeners.get('input')({ isTrusted: true, composedPath: () => [input] });
assert.equal(edited.state.safeToRelease(), false);

const iframe = fixture();
iframe.document.activeElement = new iframe.HTMLElement('iframe');
iframe.windowListeners.get('blur')();
iframe.document.activeElement = new iframe.HTMLElement('body');
assert.equal(iframe.state.safeToRelease(), false);

const audio = fixture();
const unmuted = new audio.HTMLMediaElement();
const alreadyMuted = new audio.HTMLMediaElement(true);
audio.media.push(unmuted, alreadyMuted);
assert.equal(audio.state.setMuted(true), true);
assert.equal(unmuted.muted, true);
const newMedia = new audio.HTMLMediaElement();
audio.media.push(newMedia);
audio.listeners.get('play')({ target: newMedia });
assert.equal(newMedia.muted, true);
unmuted.muted = false;
audio.listeners.get('volumechange')({ target: unmuted });
assert.equal(unmuted.muted, true);
assert.equal(audio.state.setMuted(false), true);
assert.equal(unmuted.muted, false);
assert.equal(alreadyMuted.muted, true);
assert.equal(newMedia.muted, false);
assert.equal(audio.listeners.has('play'), false);
assert.equal(audio.listeners.has('volumechange'), false);
assert.equal(fixture('file:').state, undefined);
assert.equal(fixture('https:', false).state, undefined);
console.log('iOS isolated lifecycle document fixture passed');

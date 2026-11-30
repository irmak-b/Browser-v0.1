const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const assets = path.join(__dirname, '../app/src/main/assets');
const resource = fs.readFileSync(path.join(assets, 'youtube-early.json'));
const scriptlets = JSON.parse(resource);
assert.equal(scriptlets.length, 5);
assert.equal(crypto.createHash('sha256').update(resource).digest('hex'),
  'd71d27c1ec2cdba532b4ce6a72af2e1bc8c9e0437d6f0fe35bc84e89dfd91c08');
const source = fs.readFileSync(path.join(assets, 'youtube-wrapper.js'), 'utf8').replace('/*SCRIPTLETS*/',
  () => scriptlets.map(rule => `try { ((scriptletGlobals) => {\n${rule}\n})(shared); } catch {}\n`).join(''));

function run(hostname, protocol = 'https:', port = '', mainFrame = true) {
  class XMLHttpRequest { open() {} send() {} addEventListener() {} }
  const context = {
    location: { hostname, protocol, port }, document: { readyState: 'complete', currentScript: null },
    fetch, Request, Response, XMLHttpRequest, EventTarget, console, URL, setTimeout, clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(mainFrame ? 'window = this; top = this;' : 'window = this; top = {};', context);
  vm.runInContext('self = this; document.location = location;', context);
  vm.runInContext(source, context);
  const firstFetch = context.fetch;
  vm.runInContext(source, context);
  assert.equal(context.fetch, firstFetch, 'second application must not replace installed hooks');
  vm.runInContext(`window.ytInitialPlayerResponse = {
    playerAds:[1], adPlacements:[2], adSlots:[3], streamingData:{formats:["ok"]}
  };`, context);
  return context.ytInitialPlayerResponse;
}

for (const host of ['youtube.com', 'www.youtube.com', 'm.youtube.com']) {
  const player = run(host);
  assert.equal(player.playerAds, undefined);
  assert.equal(player.adPlacements, undefined);
  assert.equal(player.adSlots, undefined);
  assert.equal(player.streamingData.formats[0], 'ok');
}
for (const parameters of [['youtube.com.example'], ['www.youtube.com', 'http:'],
  ['m.youtube.com', 'https:', '444'], ['youtube.com', 'https:', '', false]]) {
  assert.equal(run(...parameters).playerAds[0], 1);
}
console.log('Android YouTube script fixture: exact HTTPS hosts, top frame and idempotence passed');

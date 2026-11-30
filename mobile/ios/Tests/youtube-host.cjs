const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const scripts = JSON.parse(fs.readFileSync(path.join(__dirname, '../Sources/BrowserCore/Resources/youtube-early.json'), 'utf8'));
const wrapped = scripts.map(s => `try { ((scriptletGlobals) => { ${s}\n })(shared); } catch {}`).join('\n');
const wrapper = `(()=>{if(location.protocol!=='https:'||!['youtube.com','www.youtube.com','m.youtube.com'].includes(location.hostname))return;const shared={};${wrapped}})();`;
function run(host, fetchImpl = fetch) {
  class XHR { open() {} send() {} addEventListener() {} }
  const ctx = {location: { protocol: 'https:', hostname: host }, document: {readyState:'complete', currentScript:null}, fetch: fetchImpl, Request, Response, XMLHttpRequest: XHR, EventTarget, console, URL, setTimeout, clearTimeout};
  ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx); vm.runInContext(wrapper, ctx);
  vm.runInContext('window.ytInitialPlayerResponse = {playerAds:[1], adPlacements:[2], adSlots:[3], streamingData:{formats:["ok"]}}', ctx);
  return ctx;
}
for (const host of ['youtube.com', 'www.youtube.com', 'm.youtube.com']) {
  const result = run(host).ytInitialPlayerResponse;
  assert.equal(result.playerAds, undefined); assert.equal(result.adPlacements, undefined); assert.equal(result.adSlots, undefined);
  assert.equal(result.streamingData.formats[0], 'ok');
}
assert.equal(run('example.com').ytInitialPlayerResponse.playerAds[0], 1);
(async () => {
  const stub = async () => Response.json({ playerAds: [1], adPlacements: [2], adSlots: [3], streamingData: { formats: ['audio-video'] } });
  const ctx = run('www.youtube.com', stub);
  const response = await ctx.fetch('https://www.youtube.com/youtubei/v1/player');
  const data = await response.json();
  assert.equal(data.playerAds, undefined); assert.equal(data.adPlacements, undefined); assert.equal(data.adSlots, undefined);
  assert.equal(data.streamingData.formats[0], 'audio-video');
  const untouched = await (await ctx.fetch('https://www.youtube.com/other')).json();
  assert.equal(untouched.playerAds[0], 1);
  console.log('YouTube initial-player and fetch fixtures passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

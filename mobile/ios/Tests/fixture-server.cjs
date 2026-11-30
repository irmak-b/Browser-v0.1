const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

async function main() {
  const server = spawn(process.execPath, [path.join(__dirname, '../scripts/fixture-server.mjs')], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  let errors = '';
  server.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  server.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
  try {
    const ready = await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error(`Fixture server timed out: ${errors}`)), 5000);
      const check = () => {
        const match = output.match(/READY (\d+)/);
        if (match) { clearTimeout(deadline); resolve(Number(match[1])); }
      };
      server.stdout.on('data', check);
      server.once('error', error => { clearTimeout(deadline); reject(error); });
      server.once('exit', code => { clearTimeout(deadline); reject(new Error(`Fixture server exited ${code}: ${errors}`)); });
      check();
    });
    const base = `http://127.0.0.1:${ready}`;
    const response = await fetch(`${base}/fixture?stage=initial`, { cache: 'no-store' });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /ctl21_adCstmYorumUstuAlan/);
    assert.equal((await fetch(`${base}/blocked.png?stage=initial`, { cache: 'no-store' })).status, 200);
    assert.equal((await fetch(`${base}/allowed.png?stage=initial`, { cache: 'no-store' })).status, 200);
    assert.equal((await fetch(`${base}/fixture?stage=allowed`, { cache: 'no-store' })).status, 200);
    assert.equal((await fetch(`${base}/blocked.png?stage=allowed`, { cache: 'no-store' })).status, 200);
    assert.equal((await fetch(`${base}/allowed.png?stage=allowed`, { cache: 'no-store' })).status, 200);
    const counts = await (await fetch(`${base}/stats`, { cache: 'no-store' })).json();
    assert.deepEqual(counts, {
      fixtureInitialGets: 1, fixtureAllowedGets: 1,
      blockedInitialGets: 1, blockedAllowedGets: 1,
      allowedInitialGets: 1, allowedAllowedGets: 1,
    });
    console.log('iOS loopback fixture server passed');
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

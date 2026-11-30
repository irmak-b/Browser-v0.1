import http from 'node:http';

const requests = {
  fixtureInitialGets: 0, fixtureAllowedGets: 0,
  blockedInitialGets: 0, blockedAllowedGets: 0,
  allowedInitialGets: 0, allowedAllowedGets: 0,
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=', 'base64');

const server = http.createServer((req, res) => {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'cache-control': 'no-store' }).end();
    return;
  }
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const stage = url.searchParams.get('stage');
  if (path === '/fixture') {
    if (!['initial', 'allowed'].includes(stage)) { res.writeHead(400, { 'cache-control': 'no-store' }).end(); return; }
    requests[`fixture${stage[0].toUpperCase()}${stage.slice(1)}Gets`]++;
    const page = `<!doctype html><meta charset="utf-8"><div id="ctl21_adCstmYorumUstuAlan">ad marker</div><div id="ordinary">normal content</div><script>
const stage = ${JSON.stringify(stage)};
window.fixtureRequestsSettled = Promise.allSettled([
  fetch('/blocked.png?stage=' + stage, {cache:'no-store'}).catch(() => {}),
  fetch('/allowed.png?stage=' + stage, {cache:'no-store'}).catch(() => {})
]);
</script>`;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page);
  } else if (path === '/blocked.png') {
    if (!['initial', 'allowed'].includes(stage)) { res.writeHead(400, { 'cache-control': 'no-store' }).end(); return; }
    requests[`blocked${stage[0].toUpperCase()}${stage.slice(1)}Gets`]++;
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }).end(png);
  } else if (path === '/allowed.png') {
    if (!['initial', 'allowed'].includes(stage)) { res.writeHead(400, { 'cache-control': 'no-store' }).end(); return; }
    requests[`allowed${stage[0].toUpperCase()}${stage.slice(1)}Gets`]++;
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }).end(png);
  } else if (path === '/stats') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(requests));
  } else {
    res.writeHead(404, { 'cache-control': 'no-store' }).end();
  }
});

server.listen(0, '127.0.0.1', () => {
  console.log(`READY ${server.address().port}`);
});
server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});

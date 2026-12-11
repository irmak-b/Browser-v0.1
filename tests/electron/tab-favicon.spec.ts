import { _electron as electron, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

test('tabs display their own icons and replace an icon on navigation or missing artwork', async () => {
  const icon = readFileSync(resolve('src/renderer/assets/wizuard-mark.png'));
  const otherIcon = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  let defaultIconAvailable = false;
  let defaultIconRequests = 0;
  const server = createServer((request, response) => {
    if (request.url === '/first.png') {
      response.writeHead(200, { 'Content-Type': 'image/png' }).end(icon);
      return;
    }
    if (request.url === '/favicon.ico' && defaultIconAvailable) {
      defaultIconRequests++;
      response.writeHead(200, { 'Content-Type': 'image/png' }).end(icon);
      return;
    }
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (request.url === '/first') {
      response.setHeader('Set-Cookie', 'fixture=present; SameSite=Strict');
      response.end('<title>First icon</title><link rel="icon" href="/first.png">');
    } else if (request.url === '/second') {
      response.end(`<title>Second icon</title><link rel="icon" href="data:image/gif;base64,${otherIcon}">`);
    } else if (request.url === '/missing') {
      response.end('<title>Missing icon</title><link rel="icon" href="/no-image">');
    } else if (request.url === '/default') {
      response.end('<title>Standard icon</title><link rel="icon" href="https://images.invalid/custom.ico">');
    } else {
      response.writeHead(404).end('Missing icon');
    }
  });
  const requestsWithCookie: string[] = [];
  server.on('request', request => {
    if (request.url === '/first.png' && request.headers.cookie) requestsWithCookie.push(request.headers.cookie);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.ELECTRON_RENDERER_URL;
    const app = await electron.launch({ args: [resolve('.')], env, chromiumSandbox: true });
    try {
      const ui = await app.firstWindow();
      const first = ui.getByRole('tab', { name: 'First icon', exact: true }).locator('.tab-favicon img');
      const second = ui.getByRole('tab', { name: 'Second icon', exact: true }).locator('.tab-favicon img');
      const openTab = (path: string) => ui.evaluate(url => window.browser.openTab(url), origin + path);

      expect((await openTab('/first')).ok).toBe(true);
      await expect(first).toHaveJSProperty('naturalWidth', 256);
      const opened = await openTab('/second');
      expect(opened.ok).toBe(true);
      if (!opened.ok) throw new Error('Second tab was not opened');
      await expect(second).toHaveJSProperty('naturalWidth', 1);
      await expect(first).toHaveJSProperty('naturalWidth', 256);
      expect(requestsWithCookie).toEqual([]);

      expect((await ui.evaluate(({ id, url }) => window.browser.navigate(id, url), {
        id: opened.data.tabId, url: origin + '/missing',
      })).ok).toBe(true);
      const missing = ui.getByRole('tab', { name: 'Missing icon', exact: true });
      await expect(missing.locator('.tab-favicon')).toHaveText('◇');
      await expect(missing.locator('img')).toHaveCount(0);
      await expect(first).toHaveJSProperty('naturalWidth', 256);

      defaultIconAvailable = true;
      expect((await openTab('/default')).ok).toBe(true);
      const standard = ui.getByRole('tab', { name: 'Standard icon', exact: true }).locator('.tab-favicon img');
      await expect(standard).toHaveJSProperty('naturalWidth', 256);
      expect(defaultIconRequests).toBeGreaterThan(0);
    } finally { await app.close(); }
  } finally {
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
  }
});

import { randomUUID } from 'node:crypto';
import { readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';
import { instancePaths } from '../../src/main/browser/instance-key';

test('VLT-01: trusted HTTPS login prompts once and puts an OS-encrypted record in the local vault', async () => {
  const scope = randomUUID();
  const appPath = resolve('.');
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  env.BROWSER_CORE_INSTANCE_SCOPE = scope;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const app = await electron.launch({ args: [appPath], env, chromiumSandbox: true });
  const path = instancePaths(tmpdir(), tmpdir(), appPath, scope).vault;
  const file = join(path, 'test-a.sealed');
  const password = 'test-only-native-password-4937';
  try {
    await app.evaluate(({ app, dialog }) => {
      const seen = new WeakSet<Electron.Session>();
      const original = dialog.showMessageBox.bind(dialog);
      dialog.showMessageBox = (async (...args: Parameters<typeof dialog.showMessageBox>) => {
        if ((args.at(-1) as Electron.MessageBoxOptions | undefined)?.message !== 'Parola kaydedilsin mi?') return original(...args);
        Reflect.set(globalThis, 'vaultPromptShown', true);
        return { response: 1, checkboxChecked: false };
      }) as typeof dialog.showMessageBox;
      app.on('web-contents-created', (_event, wc) => {
        if (seen.has(wc.session)) return;
        seen.add(wc.session);
        wc.session.protocol.handle('https', async req => {
          const url = new URL(req.url);
          if (url.hostname !== 'credential.test') return new Response(null, { status: 404 });
          if (url.pathname === '/complete' && req.method === 'POST') {
            return new Response('<title>Test signed in</title><h1>Session confirmed</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          }
          return new Response(`<title>Test login</title><form action="/complete" method="post">
            <label>E-posta <input name="email" type="email" autocomplete="username"></label>
            <label>Parola <input name="password" type="password" autocomplete="current-password"></label>
            <button type="submit">Giriş</button></form>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        });
      });
    });
    const ui = await app.firstWindow();
    const address = ui.getByRole('textbox', { name: 'Sayfa adresi' });
    await address.fill('https://credential.test/login');
    await address.press('Enter');
    await expect(ui.getByRole('tab')).toHaveText(/Test login/);
    const site = () => app.context().pages().find(page => page.url() === 'https://credential.test/login');
    await expect.poll(() => !!site()).toBe(true);
    expect(await site()!.evaluate(() => typeof window.browser)).toBe('undefined');
    await site()!.getByLabel('E-posta').fill('test-user@example.test');
    await site()!.getByLabel('Parola').fill(password);
    expect(await app.evaluate(() => Reflect.get(globalThis, 'vaultPromptShown'))).toBeUndefined();
    await site()!.getByRole('button', { name: 'Giriş' }).click();
    await expect.poll(() => app.evaluate(() => Reflect.get(globalThis, 'vaultPromptShown'))).toBe(true);
    await ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
    await ui.getByRole('button', { name: 'Parolalar', exact: true }).click();
    const panel = ui.getByRole('complementary', { name: 'Parolalar' });
    await expect(panel.getByText('test-user@example.test')).toBeVisible();
    expect((await readFile(file)).includes(Buffer.from(password))).toBe(false);
    await panel.getByRole('button', { name: 'Parolayı sil: https://credential.test' }).click();
    await panel.getByRole('button', { name: 'Silmeyi onayla' }).click();
    await expect(panel.getByText('Henüz kayıtlı parola yok.')).toBeVisible();
  } finally {
    await app.close();
    await rm(file, { force: true });
    await rmdir(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
});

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
    const confirmation = panel.getByRole('alertdialog');
    await expect(confirmation.getByText('Bu parolayı silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.')).toBeVisible();
    await confirmation.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(panel.getByText('test-user@example.test')).toBeVisible();
    await panel.getByRole('button', { name: 'Parolayı sil: https://credential.test' }).click();
    await panel.getByRole('button', { name: 'Silmeyi onayla' }).click();
    await expect(panel.getByText('Henüz kayıtlı parola yok.')).toBeVisible();
  } finally {
    await app.close();
    await rm(file, { force: true });
    await rmdir(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
});

test('VLT-02: cloud vault encrypts before upload and keeps the account vault across logout/login', async () => {
  const scope = randomUUID();
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  env.BROWSER_CORE_INSTANCE_SCOPE = scope;
  env.BROWSER_CORE_SYNC_URL = 'https://accounts.example.test/';
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const app = await electron.launch({ args: [resolve('.')], env, chromiumSandbox: true });
  const masterKey = 'test-cloud-master-key';
  const secret = 'never-send-this-password-in-plain-text';

  try {
    await app.evaluate(({ app, dialog }) => {
      const original = dialog.showMessageBox.bind(dialog);
      dialog.showMessageBox = (async (...args: Parameters<typeof dialog.showMessageBox>) => {
        if ((args.at(-1) as Electron.MessageBoxOptions | undefined)?.message !== 'Parola kaydedilsin mi?') return original(...args);
        Reflect.set(globalThis, 'signupPasswordPromptShown', true);
        return { response: 1, checkboxChecked: false };
      }) as typeof dialog.showMessageBox;
      const seen = new WeakSet<Electron.Session>();
      app.on('web-contents-created', (_event, wc) => {
        if (seen.has(wc.session)) return;
        seen.add(wc.session);
        wc.session.protocol.handle('https', async req => {
          const url = new URL(req.url);
          if (url.hostname !== 'credential.test') return new Response(null, { status: 404 });
          if (url.pathname === '/complete' && req.method === 'POST') {
            return new Response('<title>Account created</title><h1>Account created</h1>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          }
          return new Response(`<title>Test password setup</title><form action="/complete" method="post">
            <label>E-posta <input name="email" type="email" autocomplete="username"></label>
            <label>New password <input name="password" type="password" autocomplete="new-password"></label>
            <label>Confirm password <input name="confirm" type="password" autocomplete="new-password"></label>
            <button type="submit">Hesap oluştur</button></form>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        });
      });
      const token = 'a'.repeat(64);
      const requests: { path: string; body: Record<string, unknown> | null }[] = [];
      let masterRecord: { salt: string; keyHash: string } | null = null;
      const entries: { id: string; label: string; hint: string; payload: unknown }[] = [];
      let nextEntryId = 99;
      globalThis.fetch = async (input, init) => {
        const url = new URL(String(input));
        if (url.origin !== 'https://accounts.example.test') return new Response(null, { status: 403 });
        const method = init?.method ?? 'GET';
        const path = url.pathname;
        const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
        if (path.startsWith('/api/v1/vault')) requests.push({ path, body });
        if (path === '/api/v1/status') return Response.json({ signup: false });
        if (path === '/api/v1/auth/login') {
          return Response.json({ id: '00000000-0000-4000-8000-000000000001', email: 'vault@example.test',
            token, expiresAt: new Date(Date.now() + 3600000).toISOString() });
        }
        if (path === '/api/v1/auth/logout') return new Response(null, { status: 204 });
        if (path.startsWith('/api/v1/vault')) {
          if (new Headers(init?.headers).get('Authorization') !== `Bearer ${token}`) {
            return Response.json({ error: 'unauthorized', message: 'Session is invalid.' }, { status: 401 });
          }
          if (path === '/api/v1/vault' && method === 'GET') return Response.json({ masterRecord, entries });
          if (path === '/api/v1/vault/master' && method === 'PUT') {
            masterRecord = body as { salt: string; keyHash: string };
            return new Response(null, { status: 204 });
          }
          if (path === '/api/v1/vault/entries' && method === 'POST') {
            const id = `00000000-0000-4000-8000-${String(nextEntryId++).padStart(12, '0')}`;
            const entry = { id, ...body } as { id: string; label: string; hint: string; payload: unknown };
            entries.unshift(entry);
            return Response.json({ id: entry.id, label: entry.label, hint: entry.hint }, { status: 201 });
          }
          if (path.startsWith('/api/v1/vault/entries/') && method === 'DELETE') {
            const id = path.split('/').at(-1);
            const index = entries.findIndex(entry => entry.id === id);
            if (index >= 0) entries.splice(index, 1);
            return index >= 0 ? new Response(null, { status: 204 }) : Response.json({ error: 'entry_not_found' }, { status: 404 });
          }
        }
        return Response.json({ error: 'not_found' }, { status: 404 });
      };
      Reflect.set(globalThis, 'cloudVaultRequests', requests);
    });

    const ui = await app.firstWindow();
    const menu = ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true });
    await menu.click();
    const panel = ui.locator('#browser-tools-panel');
    await panel.getByRole('button', { name: 'Hesap ve eşitleme' }).click();
    await panel.getByLabel('E-posta').fill('vault@example.test');
    await panel.getByLabel('Hesap parolası').fill('test-only-account-password');
    await panel.getByRole('button', { name: 'Giriş yap', exact: true }).click();
    await expect(panel.getByText('vault@example.test')).toBeVisible();
    await panel.getByRole('button', { name: 'Menüye dön' }).click();
    await panel.getByRole('button', { name: 'Parolalar', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Neon parola kasası' })).toBeVisible();
    await panel.getByLabel('Master Key belirle (en az 6 karakter)').fill(masterKey);
    await panel.getByRole('button', { name: 'Kasayı başlat' }).click();
    await expect(panel.getByText('Hesap için Master Key oluşturuldu.')).toBeVisible();
    await ui.getByRole('textbox', { name: 'Sayfa adresi' }).fill('https://credential.test/register');
    await ui.getByRole('textbox', { name: 'Sayfa adresi' }).press('Enter');
    const site = () => app.context().pages().find(page => page.url().startsWith('https://credential.test/'));
    await expect.poll(() => !!site()).toBe(true);
    await expect(site()!.getByLabel('New password')).toBeVisible();
    await panel.getByLabel('Uzunluk').fill('18');
    await panel.getByLabel('Küçük harfler').uncheck();
    await panel.getByRole('button', { name: 'Kayıt için şifre üret ve doldur' }).click();
    await expect(panel.getByText('Otomatik parola yeni hesap formuna dolduruldu. Kayıt tamamlanınca parolanın kaydedilmesi sorulacak.')).toBeVisible();
    const generatedPassword = await site()!.getByLabel('New password').inputValue();
    await expect(site()!.getByLabel('New password')).toHaveValue(generatedPassword);
    await expect(site()!.getByLabel('Confirm password')).toHaveValue(generatedPassword);
    const requestsAfterGeneration = await app.evaluate(() => Reflect.get(globalThis, 'cloudVaultRequests') as { path: string; body: Record<string, unknown> | null }[]);
    expect(requestsAfterGeneration.filter(request => request.path.endsWith('/vault/entries') && request.body)).toHaveLength(0);
    expect(generatedPassword).toHaveLength(18);
    expect(generatedPassword).toMatch(/[A-Z]/);
    expect(generatedPassword).not.toMatch(/[a-z]/);
    expect(generatedPassword).toMatch(/[2-9]/);
    expect([...generatedPassword].some(character => '!@#$%&*+-='.includes(character))).toBe(true);

    await site()!.getByLabel('E-posta').fill('generated-user@example.test');
    await site()!.getByRole('button', { name: 'Hesap oluştur' }).click();
    await expect(site()!.getByRole('heading', { name: 'Account created' })).toBeVisible();
    await expect.poll(() => app.evaluate(() => Reflect.get(globalThis, 'signupPasswordPromptShown'))).toBe(true);
    await panel.getByRole('button', { name: 'Menüye dön' }).click();
    await panel.getByRole('button', { name: 'Parolalar', exact: true }).click();
    await expect(panel.getByText('generated-user@example.test')).toBeVisible();
    await panel.getByLabel('Master Key').fill(masterKey);
    await panel.getByRole('button', { name: 'Kasayı aç' }).click();

    await panel.getByLabel('Site / Hesap adı').fill('Example account');
    await panel.getByLabel('Parola', { exact: true }).fill(secret);
    await panel.getByRole('button', { name: 'Şifrele ve ekle' }).click();
    await expect(panel.getByText('Parola şifrelenerek Neon kasasına eklendi.')).toBeVisible();

    const requests = await app.evaluate(() => Reflect.get(globalThis, 'cloudVaultRequests') as { path: string; body: Record<string, unknown> | null }[]);
    const masterBody = requests.find(request => request.path.endsWith('/vault/master'))?.body;
    const entryBody = requests.find(request => request.path.endsWith('/vault/entries') && request.body)?.body;
    expect(Object.keys(masterBody ?? {}).sort()).toEqual(['keyHash', 'salt']);
    expect(Object.keys((entryBody?.payload ?? {}) as object).sort()).toEqual(['authTag', 'ciphertext', 'iv', 'salt', 'version']);
    expect(entryBody?.hint).toBe('********');
    expect(JSON.stringify(requests)).not.toContain(masterKey);
    expect(JSON.stringify(requests)).not.toContain(secret);
    expect(JSON.stringify(requests)).not.toContain(generatedPassword);

    await panel.getByRole('button', { name: 'Menüye dön' }).click();
    await panel.getByRole('button', { name: 'Hesap ve eşitleme' }).click();
    await panel.getByRole('button', { name: 'Oturumu kapat' }).click();
    await expect(panel.getByLabel('E-posta')).toBeVisible();
    await panel.getByLabel('E-posta').fill('vault@example.test');
    await panel.getByLabel('Hesap parolası').fill('test-only-account-password');
    await panel.getByRole('button', { name: 'Giriş yap', exact: true }).click();
    await expect(panel.getByText('vault@example.test')).toBeVisible();
    await panel.getByRole('button', { name: 'Menüye dön' }).click();
    await panel.getByRole('button', { name: 'Parolalar', exact: true }).click();
    await expect(panel.getByText('1 şifreli kayıt bu hesaba ait.')).toBeVisible();
    await panel.getByLabel('Master Key').fill(masterKey);
    await panel.getByRole('button', { name: 'Kasayı aç' }).click();
    await expect(panel.getByText('Henüz otomatik şifre yok.')).toBeVisible();

    await panel.getByRole('button', { name: 'Sil', exact: true }).click();
    const savedConfirmation = panel.getByRole('alertdialog');
    await expect(savedConfirmation.getByText('Bu parola silinsin mi? Bu işlem geri alınamaz.')).toBeVisible();
    await savedConfirmation.getByRole('button', { name: 'İptal' }).click();
    await panel.getByRole('button', { name: 'Göster' }).click();
    await expect(panel.getByText(secret)).toBeVisible();
  } finally {
    await app.close();
  }
});

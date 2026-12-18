import { resolve } from 'node:path';
import { expect, test, _electron as electron } from '@playwright/test';

test('floating mascot shows sent text during loading and opens verified sources without moving the page', async ({}, info) => {
  const env = Object.fromEntries(Object.entries(process.env).filter((value): value is [string, string] => value[1] !== undefined));
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  env.BROWSER_CORE_SYNC_URL = '';
  env.BROWSER_CORE_MASCOT_URL = 'https://mascot.example.test';
  env.BROWSER_CORE_MASCOT_TOKEN = 'a'.repeat(64);
  const launch = () => electron.launch({ args: [resolve('.'), '--host-resolver-rules=MAP csrc.nist.gov ~NOTFOUND, MAP tr.wikipedia.org ~NOTFOUND'], env, chromiumSandbox: true });
  let app = await launch();
  try {
    await app.evaluate(() => {
      let count = 0;
      const first = { role: 'user', content: 'SHA-256 nedir?' };
      const firstReply = { role: 'assistant', content: 'Merhaba! <b>Bu metin olarak görünür.</b> https://example.test' };
      const second = { role: 'user', content: 'Peki nerede kullanılır?' };
      const secondReply = { role: 'assistant', content: 'Son cevap.' };
      const expected = [[first], [first, firstReply, second], [first, firstReply, second, secondReply, { role: 'user', content: 'Bunu örnekle.' }],
        [{ role: 'user', content: 'Yeni sohbet denemesi.' }]];
      const mockFetch: typeof fetch = async (input, init) => {
        const data = JSON.parse(String(init?.body));
        if (String(input) !== 'https://browser-core-mascot.vitruvian.workers.dev/v1/chat' || init?.redirect !== 'error'
          || new Headers(init?.headers).has('Authorization') || init?.credentials !== 'omit'
          || Object.keys(data).join() !== 'messages,persona' || data.persona !== 'cyber'
          || JSON.stringify(data.messages) !== JSON.stringify(expected[count])) {
          return new Response(null, { status: 400 });
        }
        count++;
        if (count === 2) {
          const encoder = new TextEncoder();
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              const send = (value: object) => controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
              send({ type: 'preview', text: 'Bu bir önizleme.', sourceIds: ['moon'] });
              setTimeout(() => {
                send({ type: 'reply', text: 'Son cevap.', sourceIds: ['nist'], webSources: [
                  { title: 'SHA-2', url: 'https://tr.wikipedia.org/wiki/SHA-2' },
                  { title: 'Sahte', url: 'https://example.test/forged' },
                ] });
                controller.close();
              }, 1000);
            },
          });
          return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } });
        }
        if (count === 3) {
          init?.signal?.addEventListener('abort', () => Reflect.set(globalThis, 'mascotResetAborted', true), { once: true });
          await new Promise<void>(resume => Reflect.set(globalThis, 'finishAfterReset', resume));
          return Response.json({ text: 'Silinmiş yanıt.', sourceIds: [] });
        }
        if (count === 4) return Response.json({ text: 'Yeni sohbet yanıtı.', sourceIds: [] });
        await new Promise<void>(resume => Reflect.set(globalThis, 'finishMascotTest', resume));
        return Response.json({ text: firstReply.content,
          sourceIds: ['nist', 'nist', 'https://example.test', 'constructor'] });
      };
      globalThis.fetch = mockFetch;
    });
    const ui = await app.firstWindow();
    expect((await ui.evaluate(() => window.browser.savePersona('cyber'))).ok).toBe(true);
    const button = ui.getByRole('button', { name: 'Maskota sor' });
    const popupPage = () => app.context().pages().find(page => page.url().endsWith('/mascot.html'));
    const findPopup = async () => {
      await expect.poll(() => !!popupPage()).toBe(true);
      return popupPage()!;
    };
    await button.hover();
    const before = (await button.boundingBox())!;
    await ui.mouse.down();
    await ui.mouse.move(before.x - 155, before.y - 135, { steps: 6 });
    await ui.mouse.up();
    await expect.poll(async () => (await button.boundingBox())!.x).toBeLessThan(before.x - 100);
    await expect.poll(async () => (await button.boundingBox())!.y).toBeLessThan(before.y - 100);
    const moved = (await button.boundingBox())!;
    expect(popupPage()).toBeUndefined();
    await ui.getByRole('button', { name: 'Maskotu gizle' }).click();
    await expect(button).toBeHidden();
    await ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
    await ui.getByRole('button', { name: 'Maskotu geri getir' }).click();
    await expect(button).toBeFocused();
    expect((await button.boundingBox())!.x).toBe(moved.x);
    await button.press('Enter');
    let popup = await findPopup();
    let panel = popup.getByRole('complementary', { name: 'Maskot asistanı' });
    expect(await popup.evaluate(() => ({ narrow: typeof window.mascotPopup, browser: typeof window.browser, vault: typeof window.vault })))
      .toEqual({ narrow: 'object', browser: 'undefined', vault: 'undefined' });
    let message = panel.getByRole('textbox', { name: 'Mesajın' });
    await message.fill('SHA-256 nedir?');
    await panel.getByRole('button', { name: 'Gönder' }).click();
    await expect(panel.getByRole('log').getByText('SHA-256 nedir?')).toBeVisible();
    await expect(message).toHaveValue('');
    await expect(panel.getByRole('status')).toHaveText('Düşünüyor…');
    await expect(panel.locator('.mascot-chat-skeleton i')).toHaveCount(3);
    await popup.screenshot({ path: info.outputPath('mascot-thinking.png'), animations: 'disabled' });
    await panel.getByRole('button', { name: 'Asistanı kapat' }).click();
    await expect.poll(() => !!popupPage()).toBe(false);
    await expect.poll(() => app.evaluate(() => {
      const resume = Reflect.get(globalThis, 'finishMascotTest');
      if (typeof resume !== 'function') return false;
      resume();
      return true;
    })).toBe(true);
    await button.click();
    popup = await findPopup();
    panel = popup.getByRole('complementary', { name: 'Maskot asistanı' });
    await expect(panel.getByText('Merhaba! <b>Bu metin olarak görünür.</b> https://example.test')).toBeVisible();
    await expect(panel.getByRole('status')).toHaveCount(0);
    await expect(panel.getByRole('log').getByText('SHA-256 nedir?')).toHaveCount(1);
    await expect(panel.locator('.mascot-chat-log b')).toHaveCount(0);
    const source = panel.getByRole('link', { name: /NIST/ });
    await expect(panel.getByRole('link')).toHaveCount(1);
    await expect(ui.getByRole('dialog', { name: 'Maskot asistanı' })).toHaveCount(0);
    await expect(source).toHaveAttribute('href', 'https://csrc.nist.gov/pubs/fips/180-4/upd1/final');
    await panel.getByRole('button', { name: 'Asistanı kapat' }).click();
    await expect.poll(() => !!popupPage()).toBe(false);
    await expect(button).toBeFocused();
    await button.click();
    popup = await findPopup();
    panel = popup.getByRole('complementary', { name: 'Maskot asistanı' });
    message = panel.getByRole('textbox', { name: 'Mesajın' });
    await expect(panel.getByText('Merhaba! <b>Bu metin olarak görünür.</b> https://example.test')).toBeVisible();
    await message.fill('Peki nerede kullanılır?');
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await expect(panel.getByText(/Cloudflare’a gönderilir|Sesli oku|Wikipedia’da ara/)).toHaveCount(0);
    await panel.getByRole('button', { name: 'Gönder' }).click();
    await expect(panel.getByText('Bu bir önizleme.')).toBeVisible();
    await expect(panel.locator('.mascot-chat-turn').last().getByRole('link')).toHaveCount(0);
    await expect(panel.getByText('Son cevap.')).toBeVisible();
    await panel.getByRole('button', { name: 'Asistanı kapat' }).click();
    await expect.poll(() => !!popupPage()).toBe(false);
    await button.click();
    popup = await findPopup();
    panel = popup.getByRole('complementary', { name: 'Maskot asistanı' });
    const webSource = panel.getByRole('link', { name: 'SHA-2', exact: true });
    await expect(webSource).toHaveAttribute('href', 'https://tr.wikipedia.org/wiki/SHA-2');
    await expect(panel.getByRole('link', { name: 'Sahte' })).toHaveCount(0);
    await webSource.press('Enter');
    await expect(panel).toBeVisible();
    await expect.poll(() => ui.evaluate(async () => {
      const state = await window.browser.getState();
      return state.ok ? state.data.tabs.length : 0;
    })).toBe(2);

    const fixtureUrl = await ui.evaluate(async () => {
      const state = await window.browser.getState();
      if (!state.ok || !state.data.activeTabId) return null;
      const result = await window.browser.navigate(state.data.activeTabId, state.data.fixtureUrl);
      return result.ok ? state.data.fixtureUrl : null;
    });
    expect(fixtureUrl).toBeTruthy();
    await expect.poll(async () => app.evaluate(({ BrowserWindow, WebContentsView }, url) => {
      const window = BrowserWindow.getAllWindows()[0]!;
      const views = window.contentView.children.filter((child): child is Electron.WebContentsView => child instanceof WebContentsView);
      const site = views.find(child => child.getVisible() && child.webContents.getURL() === url);
      const floating = views.at(-1);
      return !!site && site.getBounds().width === window.getContentBounds().width && !!floating?.getVisible()
        && floating.webContents.getURL().endsWith('/mascot.html') && floating.getBounds().width < site.getBounds().width;
    }, fixtureUrl)).toBe(true);

    message = panel.getByRole('textbox', { name: 'Mesajın' });
    await message.fill('Bunu örnekle.');
    await panel.getByRole('button', { name: 'Gönder' }).click();
    await expect.poll(() => app.evaluate(() => typeof Reflect.get(globalThis, 'finishAfterReset'))).toBe('function');
    const reset = panel.getByRole('button', { name: 'Sohbeti sıfırla' });
    await reset.click();
    await expect(panel.locator('.mascot-chat-turn')).toHaveCount(0);
    await expect(panel.getByRole('link')).toHaveCount(0);
    await expect(reset).toBeDisabled();
    expect(await app.evaluate(() => Reflect.get(globalThis, 'mascotResetAborted'))).toBe(true);
    await app.evaluate(() => Reflect.get(globalThis, 'finishAfterReset')());
    expect(await popup.evaluate(() => window.mascotPopup.openSource('https://tr.wikipedia.org/wiki/SHA-2')))
      .toMatchObject({ ok: false, errorCode: 'INVALID_INPUT' });
    await message.fill('Yeni sohbet denemesi.');
    await panel.getByRole('button', { name: 'Gönder' }).click();
    await expect(panel.getByText('Yeni sohbet yanıtı.')).toBeVisible();
    await expect(panel.locator('.mascot-chat-turn')).toHaveCount(1);

    await app.close();
    app = await launch();
    const restarted = await app.firstWindow();
    await restarted.getByRole('button', { name: 'Maskota sor' }).click();
    const restartedChat = await findPopup();
    await expect(restartedChat.getByRole('log')).toBeVisible();
    await expect(restartedChat.locator('.mascot-chat-turn')).toHaveCount(0);
  } finally { await app.close(); }
});

test('public mascot remains open across account transitions without sending account credentials', async () => {
  const env = Object.fromEntries(Object.entries(process.env).filter((value): value is [string, string] => value[1] !== undefined));
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  delete env.BROWSER_CORE_MASCOT_TOKEN;
  delete env.BROWSER_CORE_MASCOT_URL;
  env.BROWSER_CORE_SYNC_URL = 'https://accounts.example.test/';
  const app = await electron.launch({ args: [resolve('.')], env, chromiumSandbox: true });
  try {
    await app.evaluate(() => {
      const token = 'a'.repeat(64);
      globalThis.fetch = async (input, init) => {
        const url = new URL(String(input));
        if (url.href === 'https://browser-core-mascot.vitruvian.workers.dev/v1/chat') {
          const headers = new Headers(init?.headers);
          const { messages } = JSON.parse(String(init?.body));
          if (headers.has('Authorization') || headers.get('X-Wizuard-Client') !== 'desktop'
            || messages.length !== 1 || messages[0].content !== 'Merhaba ekip') return new Response(null, { status: 400 });
          return Response.json({ text: 'Ekip maskotu burada.', sourceIds: [] });
        }
        if (url.origin !== 'https://accounts.example.test') return new Response(null, { status: 403 });
        if (url.pathname === '/api/v1/auth/login') return Response.json({ email: 'team@example.test', token, expiresAt: new Date(Date.now() + 3600000).toISOString() });
        if (new Headers(init?.headers).get('Authorization') !== `Bearer ${token}`) return new Response(null, { status: 401 });
        if (url.pathname === '/api/v1/auth/logout') return new Response(null, { status: 204 });
        return new Response(null, { status: 404 });
      };
    });
    const ui = await app.firstWindow();
    await ui.getByRole('button', { name: 'Maskota sor' }).click();
    await expect.poll(() => app.context().pages().some(page => page.url().endsWith('/mascot.html'))).toBe(true);
    const chat = app.context().pages().find(page => page.url().endsWith('/mascot.html'))!;
    const send = async () => {
      await chat.getByRole('textbox', { name: 'Mesajın' }).fill('Merhaba ekip');
      await chat.getByRole('button', { name: 'Gönder' }).click();
    };
    await send();
    await expect(chat.getByText('Ekip maskotu burada.').last()).toBeVisible();
    expect((await ui.evaluate(() => window.browser.enterAccount('team@example.test', 'test-only-password', false))).ok).toBe(true);
    await expect(chat.locator('.mascot-chat-turn')).toHaveCount(1);
    await send();
    await expect(chat.getByText('Ekip maskotu burada.').last()).toBeVisible();
    expect((await ui.evaluate(() => window.browser.leaveAccount())).ok).toBe(true);
    await expect(chat.locator('.mascot-chat-turn')).toHaveCount(2);
  } finally { await app.close(); }
});

test('guest and signed-in UI share the selected persona with chat even when profile sync fails', async () => {
  const env = { ...process.env, BROWSER_CORE_INSTANCE_SCOPE: crypto.randomUUID(), BROWSER_CORE_SYNC_URL: 'https://accounts.example.test/' };
  const app = await electron.launch({ args: [resolve('.')], env, chromiumSandbox: true });
  try {
    await app.evaluate(() => {
      let saved = 'creational';
      let available = false;
      globalThis.fetch = async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname === '/v1/chat') {
          const { persona, messages } = JSON.parse(String(init?.body));
          return Response.json({ text: persona + '/' + messages.length, sourceIds: [] });
        }
        if (url.pathname.endsWith('/auth/login')) return Response.json({ email: 'theme@example.test', token: 'a'.repeat(64), expiresAt: new Date(Date.now() + 3600000).toISOString() });
        if (url.pathname.endsWith('/auth/logout')) return new Response(null, { status: 204 });
        if (url.pathname.endsWith('/me/persona')) {
          if (init?.method === 'PUT') {
            if (!available) { available = true; return new Response(null, { status: 503 }); }
            saved = JSON.parse(String(init.body)).persona;
          }
          return Response.json({ persona: saved });
        }
        return Response.json({ signup: false });
      };
    });
    const ui = await app.firstWindow();
    ui.setDefaultTimeout(6000);
    const html = ui.locator('html');
    const settings = async () => {
      await ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
      await ui.getByRole('button', { name: 'Ayarlar', exact: true }).click();
    };
    const close = () => ui.getByRole('button', { name: 'Tarayıcı menüsünü kapat' }).click();
    const choose = async (value: string) => {
      await ui.getByRole('combobox', { name: 'Persona', exact: true }).selectOption(value);
      await expect(html).toHaveAttribute('data-character', value);
    };
    const ask = async (style: string) => {
      await ui.getByRole('button', { name: 'Maskota sor' }).click();
      const page = () => app.context().pages().find(p => p.url().endsWith('/mascot.html'));
      await expect.poll(() => !!page()).toBe(true);
      const chat = page()!;
      await chat.getByRole('textbox', { name: 'Mesajın' }).fill('SHA-256 nedir?');
      await chat.getByRole('button', { name: 'Gönder' }).click();
      await expect(chat.getByText(style + '/1', { exact: true }).last()).toBeVisible();
      await chat.getByRole('button', { name: 'Asistanı kapat' }).click();
      await expect.poll(() => !!page()).toBe(false);
    };
    for (const persona of ['creational', 'developer', 'cyber']) {
      await settings();
      await choose(persona);
      await close();
      await ask(persona);
    }
    const login = async () => {
      await ui.locator('.account-button').click();
      await ui.getByLabel('E-posta').fill('theme@example.test');
      await ui.getByLabel('Hesap parolası').fill('test-only-password');
      await ui.locator('.tools-form button[type=submit]').click();
      await expect(ui.getByText('Oturumu kapat', { exact: true })).toBeVisible();
      await close();
    };
    await login();
    await expect(html).toHaveAttribute('data-character', 'creational');
    await settings();
    for (const theme of ['light','dark','system']) {
      await ui.getByRole('combobox', { name: 'Tema', exact: true }).selectOption(theme);
      if (theme !== 'system') await expect(ui.locator('.shell')).toHaveAttribute('data-theme', theme);
    }
    await choose('developer');
    const retry = ui.getByText('Eşitlemeyi tekrar dene', { exact: true });
    await expect(retry).toBeVisible();
    await close();
    await ask('developer');
    await ui.locator('.account-button').click();
    await ui.getByText('Oturumu kapat', { exact: true }).click();
    await expect(html).toHaveAttribute('data-character', 'cyber');
    await close();
    await login();
    await expect(html).toHaveAttribute('data-character', 'developer');
    await settings();
    await retry.click();
    await expect(retry).toBeHidden();
    await choose('creational');
    await close();
    await ask('creational');
  } finally { await app.close(); }
});

import { randomUUID } from 'node:crypto';
import { readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { expect, test, _electron as electron, type Page } from '@playwright/test';
import { instancePaths } from '../../src/main/browser/instance-key';
import { PERSONA_QUESTIONS, recommendPersonas } from '../../src/renderer/onboarding/scoring';

function isolatedInstallation() {
  const scope = randomUUID();
  const appPath = resolve('.');
  const env = Object.fromEntries(Object.entries(process.env)
    .filter((entry): entry is [string, string] => entry[1] !== undefined));
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  delete env.BROWSER_CORE_TEST_SKIP_PERSONA;
  env.BROWSER_CORE_INSTANCE_SCOPE = scope;
  const paths = instancePaths(tmpdir(), tmpdir(), appPath, scope);
  return {
    launch: () => electron.launch({ args: [appPath], env, chromiumSandbox: true }),
    readPreference: async () => JSON.parse(await readFile(paths.persona, 'utf8')),
    cleanup: async () => {
      await rm(paths.persona, { force: true });
      await rmdir(dirname(paths.persona)).catch(() => undefined);
    },
  };
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
  await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
  return page.getByRole('complementary', { name: 'Ayarlar' });
}

test('first launch recommends, saves, restores and allows changing a persona', async ({}, info) => {
  const install = isolatedInstallation();
  let app = await install.launch();
  try {
    let ui = await app.firstWindow();
    let dialog = ui.getByRole('dialog', { name: 'Tarayıcı görünümünü seç' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Sonraki' })).toBeDisabled();
    await ui.screenshot({ path: info.outputPath('persona-start.png') });
    for (const [index, question] of PERSONA_QUESTIONS.entries()) {
      const answer = question.options.find(option => option.character === 'cyber')!;
      await dialog.getByRole('radio', { name: answer.label }).check();
      await dialog.getByRole('button', { name: index === PERSONA_QUESTIONS.length - 1 ? 'Sonucu gör' : 'Sonraki' }).click();
    }
    await expect(dialog.getByRole('heading', { name: 'Önerimiz Security' })).toBeVisible();
    await expect.poll(() => dialog.locator('img').evaluateAll(images =>
      images.every(image => image instanceof HTMLImageElement && image.naturalWidth > 0))).toBe(true);
    await ui.screenshot({ path: info.outputPath('persona-result.png') });
    await dialog.getByRole('button', { name: 'Temayı uygula' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(ui.locator('html')).toHaveAttribute('data-character', 'cyber');
    expect(await install.readPreference()).toBe('cyber');

    await app.close();
    app = await install.launch();
    ui = await app.firstWindow();
    await expect(ui.locator('html')).toHaveAttribute('data-character', 'cyber');
    dialog = ui.getByRole('dialog', { name: 'Tarayıcı görünümünü seç' });
    await expect(dialog).toHaveCount(0);
    const fixture = await ui.evaluate(async () => {
      const state = await window.browser.getState();
      if (!state.ok || !state.data.activeTabId) throw new Error('Test sekmesi açılamadı.');
      return window.browser.navigate(state.data.activeTabId, state.data.fixtureUrl);
    });
    expect(fixture.ok).toBe(true);
    const nativePage = () => app.evaluate(({ BrowserWindow, WebContentsView }) => {
      const host = BrowserWindow.getAllWindows()[0]!;
      const view = host.contentView.children.find(child => child instanceof WebContentsView && child.webContents.id !== host.webContents.id);
      if (!(view instanceof WebContentsView)) return null;
      return { id: view.webContents.id, visible: view.getVisible() };
    });
    await expect.poll(async () => (await nativePage())?.visible).toBe(true);
    const original = await nativePage();
    const settings = await openSettings(ui);
    await settings.getByRole('combobox', { name: 'Persona' }).selectOption('developer');
    await expect(ui.locator('html')).toHaveAttribute('data-character', 'developer');
    expect(await install.readPreference()).toBe('developer');
    expect(await nativePage()).toEqual(original);
    await settings.getByRole('button', { name: 'Anketi tekrar çöz' }).click();
    await expect(dialog).toBeVisible();
    await expect.poll(nativePage).toEqual({ ...original, visible: false });
    await dialog.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(ui.locator('html')).toHaveAttribute('data-character', 'developer');
    await expect(dialog).toHaveCount(0);
    await expect.poll(nativePage).toEqual(original);
  } finally {
    await app.close();
    await install.cleanup();
  }
});

test('skipping keeps the default appearance on the next launch', async () => {
  const install = isolatedInstallation();
  let app = await install.launch();
  try {
    let ui = await app.firstWindow();
    await ui.getByRole('button', { name: 'Anketi atla' }).click();
    await expect(ui.getByRole('dialog')).toHaveCount(0);
    expect(await install.readPreference()).toBe('default');
    await app.close();
    app = await install.launch();
    ui = await app.firstWindow();
    await expect(ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true })).toBeVisible();
    await expect(ui.getByRole('dialog')).toHaveCount(0);
    expect(await ui.locator('html').getAttribute('data-character')).toBeNull();
  } finally {
    await app.close();
    await install.cleanup();
  }
});

test('equal top scores suggest both themes', () => {
  expect(recommendPersonas(['cyber', 'creational', 'cyber', 'developer', 'creational'])).toEqual(['creational', 'cyber']);
});

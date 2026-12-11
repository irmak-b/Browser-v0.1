import { expect, test, _electron as electron, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { rm, rmdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { instancePaths } from '../../src/main/browser/instance-key';

async function openBookmarks(ui: Page) {
  await ui.getByRole('button', { name: 'Tarayıcı menüsü', exact: true }).click();
  await ui.getByRole('button', { name: 'Yer imleri', exact: true }).click();
  return ui.getByRole('complementary', { name: 'Yer imleri' });
}

test('BK-01: bookmark menu CRUD persists and stays isolated by profile', async () => {
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  env.BROWSER_CORE_INSTANCE_SCOPE = randomUUID();
  const appPath = resolve('.');
  const paths = instancePaths(tmpdir(), tmpdir(), appPath, env.BROWSER_CORE_INSTANCE_SCOPE);
  const launch = () => electron.launch({ args: [appPath], env, chromiumSandbox: true });
  let app = await launch();
  try {
    let ui = await app.firstWindow();
    const { url, epoch } = await ui.evaluate(async () => {
      const state = await window.browser.getState();
      if (!state.ok || !state.data.activeTabId) throw new Error('Browser Core unavailable');
      const url = new URL('/page/1?bookmark=test#section', state.data.fixtureUrl).href;
      const result = await window.browser.navigate(state.data.activeTabId, url);
      if (!result.ok) throw new Error('Could not open fixture');
      return { url, epoch: state.data.contextEpoch };
    });
    await expect(ui.getByRole('tab')).toHaveText(/Sayfa 1/);
    let panel = await openBookmarks(ui);
    await expect(panel.getByText('Henüz yer imi yok.')).toBeVisible();
    await panel.getByRole('button', { name: 'Yer imi ekle' }).click();
    await expect(panel.getByRole('textbox', { name: 'Web adresi' })).toHaveValue(url);
    await expect(panel.getByRole('textbox', { name: 'Başlık' })).not.toHaveValue('');
    await panel.getByRole('textbox', { name: 'Başlık' }).fill('Sunum yer imi');
    await panel.getByRole('button', { name: 'Kaydet' }).click();
    await expect(panel.getByRole('status')).toHaveText('Yer imi eklendi.');

    const bookmark = panel.getByRole('button', { name: 'Aç: Sunum yer imi' });
    const remove = panel.getByRole('button', { name: 'Sil: Sunum yer imi' });
    const bookmarkBox = (await bookmark.boundingBox())!;
    const removeBox = (await remove.boundingBox())!;
    expect(removeBox.x).toBeGreaterThan(bookmarkBox.x);
    expect(Math.abs(removeBox.y - bookmarkBox.y)).toBeLessThan(8);
    await bookmark.press('F2');
    await panel.getByRole('textbox', { name: 'Başlık' }).fill('Düzenlenmiş yer imi');
    await panel.getByRole('button', { name: 'Kaydet' }).click();
    await expect(panel.getByRole('status')).toHaveText('Yer imi güncellendi.');
    await panel.getByRole('button', { name: 'Aç: Düzenlenmiş yer imi' }).click();
    await expect(ui.getByRole('tab')).toHaveCount(2);
    await expect(ui.getByRole('textbox', { name: 'Sayfa adresi' })).toHaveValue(url);

    const isolation = await ui.evaluate(async (epoch) => {
      const list = await window.browser.listBookmarks(epoch);
      if (!list.ok || !list.data[0]) throw new Error('No bookmark');
      const id = list.data[0].id;
      const invalid = await window.browser.saveBookmark(epoch, { title: 'Geçersiz', url: 'file:///invalid' });
      const switched = await window.browser.switchDevelopmentIdentity('test-b');
      if (!switched.ok) throw new Error('Could not switch profile');
      const wrongProfile = await window.browser.removeBookmark(switched.contextEpoch, id);
      const stale = await window.browser.listBookmarks(epoch);
      return { invalid, wrongProfile, stale };
    }, epoch);
    expect(isolation.invalid).toMatchObject({ ok: false, errorCode: 'INVALID_INPUT' });
    expect(isolation.wrongProfile).toMatchObject({ ok: false, errorCode: 'INVALID_INPUT' });
    expect(isolation.stale).toMatchObject({ ok: false, errorCode: 'OPERATION_CANCELLED' });
    panel = await openBookmarks(ui);
    await expect(panel.getByText('Henüz yer imi yok.')).toBeVisible();

    await app.close();
    app = await launch();
    ui = await app.firstWindow();
    panel = await openBookmarks(ui);
    await expect(panel.getByRole('button', { name: 'Aç: Düzenlenmiş yer imi' })).toBeVisible();
    await panel.getByRole('button', { name: 'Sil: Düzenlenmiş yer imi' }).click();
    await panel.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(panel.getByRole('button', { name: 'Aç: Düzenlenmiş yer imi' })).toBeVisible();
    await panel.getByRole('button', { name: 'Sil: Düzenlenmiş yer imi' }).click();
    await panel.getByRole('button', { name: 'Silmeyi onayla' }).click();
    await expect(panel.getByRole('status')).toHaveText('Yer imi silindi.');
    await panel.getByRole('button', { name: 'Menüye dön' }).click();
    await ui.getByRole('button', { name: 'Yer imleri', exact: true }).click();
    await expect(panel.getByText('Henüz yer imi yok.')).toBeVisible();
  } finally {
    await app.close();
    await rm(join(paths.bookmarks, 'test-a.json'), { force: true });
    await rm(join(paths.bookmarks, 'test-b.json'), { force: true });
    await rmdir(paths.bookmarks).catch(error => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    });
  }
});

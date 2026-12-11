import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalBookmarkStore, parseBookmarkDraft } from '../../src/main/browser/bookmarks';
import { CHARACTER_TYPES } from '../../src/shared/character';
import { STARTER_BOOKMARKS } from '../../src/shared/starter-bookmarks';

test('bookmark mutations serialize and corrupted files are preserved', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'browser-core-bookmarks-test-'));
  try {
    const store = new LocalBookmarkStore(directory);
    await Promise.all([
      store.save('test-a', { title: 'Bir', url: 'https://example.test/1' }),
      store.save('test-a', { title: 'İki', url: 'https://example.test/2' }),
    ]);
    const reopened = new LocalBookmarkStore(directory);
    assert.deepEqual((await reopened.list('test-a')).map(bookmark => bookmark.title), ['İki', 'Bir']);
    assert.deepEqual(await reopened.list('test-b'), []);

    const file = join(directory, 'test-a.json');
    await writeFile(file, '{bad', 'utf8');
    await assert.rejects(reopened.save('test-a', { title: 'Üç', url: 'https://example.test/3' }), { code: 'INTERNAL_ERROR' });
    assert.equal(await readFile(file, 'utf8'), '{bad');
    const [entry] = await reopened.save('test-b', { title: 'Üç', url: 'https://example.test/3' });
    assert.equal(entry?.title, 'Üç');
  } finally {
    await rm(join(directory, 'test-a.json'), { force: true });
    await rm(join(directory, 'test-b.json'), { force: true });
    await rmdir(directory);
  }
});

test('bookmark address preserves web links and rejects searches, credentials and other protocols', () => {
  assert.deepEqual(parseBookmarkDraft({ title: ' Örnek ', url: ' https://EXAMPLE.test/view?v=1#baslik ' }),
    { title: 'Örnek', url: 'https://example.test/view?v=1#baslik' });
  for (const url of ['örnek arama', 'javascript:void(0)', 'https://user:pass@example.test/', 'file:///test', 'https:///']) {
    assert.throws(() => parseBookmarkDraft({ title: 'Örnek', url }));
  }
});

test('starter sets add explicitly, are idempotent, and preserve edited and deleted state', async () => {
  for (const persona of CHARACTER_TYPES) {
    assert.equal(STARTER_BOOKMARKS[persona].length, 5);
    for (const { title, url } of STARTER_BOOKMARKS[persona]) assert.deepEqual(parseBookmarkDraft({ title, url }), { title, url });
  }
  const directory = await mkdtemp(join(tmpdir(), 'browser-core-starter-test-'));
  try {
    const store = new LocalBookmarkStore(directory);
    const alreadySaved = STARTER_BOOKMARKS.developer[0];
    const [personal] = await store.save('test-a', { title: 'Kendi MDN kaydım', url: alreadySaved.url });
    const [first, second] = await Promise.all([store.addStarter('test-a', 'developer'), store.addStarter('test-a', 'developer')]);
    assert.deepEqual(first, second);
    assert.equal(second.length, 5);
    assert.deepEqual(second[0], personal);

    const edited = second.find(bookmark => bookmark.starterId === 'developer:react')!;
    const removed = second.find(bookmark => bookmark.starterId === 'developer:git')!;
    await store.save('test-a', { title: 'Benim React notlarım', url: 'https://react.dev/reference/react' }, edited.id);
    await store.remove('test-a', removed.id);

    const reopened = new LocalBookmarkStore(directory);
    const persisted = await reopened.list('test-a');
    assert.equal(persisted.find(entry => entry.id === edited.id)?.starterId, edited.starterId);
    assert.ok(!persisted.some(entry => entry.starterId === removed.starterId));
    assert.deepEqual(await reopened.list('test-b'), []);
    const restored = await reopened.addStarter('test-a', 'developer');
    assert.equal(restored.length, 5);
    assert.equal(restored.find(entry => entry.starterId === 'developer:react')?.title, 'Benim React notlarım');
    assert.notEqual(restored.find(entry => entry.starterId === removed.starterId)?.id, removed.id);
  } finally {
    await rm(join(directory, 'test-a.json'), { force: true });
    await rmdir(directory);
  }
});

test('first visits to new personas follow consent, and fully deleted and legacy packs stay deleted', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'browser-core-starter-switch-test-'));
  try {
    const store = new LocalBookmarkStore(directory);
    assert.deepEqual(await store.list('test-a', 'developer'), []);
    await store.addStarter('test-a', 'developer');
    const entries = await store.list('test-a', 'cyber');
    const cyber = entries.filter(entry => entry.starterId?.startsWith('cyber:'));
    assert.equal(cyber.length, 5);
    for (const entry of cyber) await store.remove('test-a', entry.id);

    const reopened = new LocalBookmarkStore(directory);
    const active = await reopened.list('test-a', 'cyber');
    assert.equal(active.length, 5);
    assert.ok(active.every(entry => entry.starterId?.startsWith('developer:')));
    assert.equal((await reopened.list('test-a', 'creational')).length, 10);
    assert.equal((await reopened.addStarter('test-a', 'cyber')).length, 15);

    await writeFile(join(directory, 'test-b.json'), JSON.stringify(active), 'utf8');
    assert.deepEqual(await reopened.list('test-b', 'cyber'), active);
  } finally {
    await rm(join(directory, 'test-a.json'), { force: true });
    await rm(join(directory, 'test-b.json'), { force: true });
    await rmdir(directory);
  }
});

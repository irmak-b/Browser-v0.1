import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalBookmarkStore, parseBookmarkDraft } from '../../src/main/browser/bookmarks';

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

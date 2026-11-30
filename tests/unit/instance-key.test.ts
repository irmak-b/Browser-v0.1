import test from 'node:test';
import assert from 'node:assert/strict';
import { basename, dirname, join, normalize } from 'node:path';
import { instancePaths } from '../../src/main/browser/instance-key';

test('the same installation keeps a stable lock and bookmark location across relaunches', () => {
  const paths = instancePaths('C:/Temp', 'C:/AppData', 'C:/Projects/Browser');
  assert.deepEqual(paths, instancePaths('C:/Temp', 'C:/AppData', 'c:\\projects\\browser\\'));
  assert.match(basename(paths.lockRoot), /^BrowserCore-instance-[a-f0-9]{32}$/);
  assert.equal(dirname(paths.lockRoot), normalize('C:/Temp'));
  assert.equal(dirname(paths.bookmarks), join('C:/AppData', 'BrowserCore-bookmarks'));
});

test('different installations and scoped tests cannot share a lock or bookmark files', () => {
  const ordinary = instancePaths('C:/Temp', 'C:/AppData', 'C:/A');
  const copies = [
    instancePaths('C:/Temp', 'C:/AppData', 'C:/B'),
    instancePaths('C:/Temp', 'C:/AppData', 'C:/A', 'scope-a'),
    instancePaths('C:/Temp', 'C:/AppData', 'C:/A', 'scope-b'),
  ];
  for (const key of ['lockRoot', 'bookmarks'] as const) {
    assert.equal(new Set([ordinary, ...copies].map(paths => paths[key])).size, 4);
  }
  assert.equal(dirname(copies[1]!.bookmarks), join('C:/Temp', 'BrowserCore-bookmarks'));
});

test('namespace is bounded data and never used as a path', () => {
  const ordinary = instancePaths('C:/Temp', 'C:/AppData', 'C:/A');
  for (const scope of ['../other', 'C:\\Profiles', 'x'.repeat(65), 'with space', '\0']) {
    assert.deepEqual(instancePaths('C:/Temp', 'C:/AppData', 'C:/A', scope), ordinary);
  }
});

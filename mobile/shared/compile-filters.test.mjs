import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules, nativeUrlFilter, readPinnedSources } from './compile-filters.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('host rules are compiled only when global and representable', () => {
  const result = compileRules({
    sample: [
      '||ads.example^',
      '||media.example^$media',
      '||important.example^$important',
      '||disabled.example^',
      '||disabled.example^$badfilter',
      '@@||allowed.example^',
      '||allowed.example^',
      '@@||scoped.example^$script,domain=news.example',
      '||scoped.example^',
      '@@||complex.example/path^',
      '||complex.example^',
      '*_ad_$media,domain=youtube.com,3p',
      '||youtube.com/watch?$xhr,domain=example.com',
      '||googlevideo.com/initplayback?source=youtube&*$xhr,domain=youtube.com',
    ].join('\n'),
  });
  assert.deepEqual(result.android.blockedHosts, ['ads.example']);
  assert.deepEqual(result.android.allowedHosts, ['allowed.example']);
  assert.equal(result.counts.importantRulesSkipped, 1);
  assert.equal(result.counts.networkBadfiltered, 1);
  assert.equal(result.counts.scopedExceptions, 1);
  assert.equal(result.counts.complexExceptions, 1);
  assert.equal(result.counts.networkOptionsUnsupported, 1);
});

test('child and parent exceptions suppress overlapping native host blocks', () => {
  const result = compileRules({
    sample: [
      '||ads.test^',
      '||child.ads.test^',
      '@@||child.ads.test^$script,domain=news.test',
      '||ads.news.example^',
      '||cdn.news.example^',
      '@@||cdn.news.example^$script,domain=news.example',
      '||ads.foo.co.uk^',
      '||cdn.bar.co.uk^',
      '@@||cdn.bar.co.uk^$script',
      '||allow.test^',
      '||child.allow.test^',
      '@@||allow.test^',
    ].join('\n'),
  });
  assert.deepEqual(result.android.blockedHosts, ['ads.foo.co.uk', 'ads.news.example']);
  assert.deepEqual(result.android.allowedHosts, ['allow.test']);
});

test('only narrow class and ID cosmetics survive; matching exceptions remove them', () => {
  const result = compileRules({
    turkish: [
      'donanimhaber.com##.dh-inline-ad',
      'donanimhaber.com##.dh-comments-ad',
      'donanimhaber.com###primeContainerDetail',
      'donanimhaber.com##.ad-card:has(> .sponsor)',
      'donanimhaber.com#@#.dh-comments-ad',
      'site.example##.ad',
      'sub.site.example#@#.ad',
      'ads.news.example##.inline-ad',
      'cdn.news.example#@#.inline-ad',
      'document.example##.banner',
      '@@||document.example^$document',
      'hidden.example##.sponsored',
      '@@||hidden.example^$elemhide',
      'global.example##.global-ad',
      '#@#.global-ad',
      'other.example##.negative-exception',
      'site.example,~other.example#@#.negative-exception',
      'site.example,~other.example##.scoped-ad',
      'site.example##+js(set, ad, false)',
    ].join('\n'),
  });
  assert.deepEqual(result.android.cosmetics['donanimhaber.com'], ['#primeContainerDetail', '.dh-inline-ad']);
  assert.equal(result.android.cosmetics['site.example'], undefined);
  assert.deepEqual(result.android.cosmetics['ads.news.example'], ['.inline-ad']);
  assert.equal(result.android.cosmetics['document.example'], undefined);
  assert.equal(result.android.cosmetics['hidden.example'], undefined);
  assert.equal(result.android.cosmetics['global.example'], undefined);
  assert.equal(result.android.cosmetics['other.example'], undefined);
  assert.ok(result.counts.cosmeticSelectorsUnsupported >= 1);
  assert.ok(result.counts.cosmeticScopedOrGlobal >= 2);
});

test('complex global and negative exceptions do not become blanket hides', () => {
  const result = compileRules({
    sample: [
      'complex.example##.banner',
      'site.example,~other.example#@#div:has(.banner)',
    ].join('\n'),
  });
  assert.deepEqual(result.android.cosmetics, { 'complex.example': ['.banner'] });
});

test('WK URL filters use supported host-boundary patterns without false host suffixes', () => {
  const filter = new RegExp(nativeUrlFilter('ads.test'));
  assert.equal(filter.test('https://ads.test/'), true);
  assert.equal(filter.test('http://child.ads.test:8443/path'), true);
  assert.equal(filter.test('https://ad.test.evil/'), false);
  assert.equal(filter.test('https://evilads.test/'), false);
  assert.equal(filter.test('https://user@ads.test/'), false);
  assert.equal(filter.test('https://evil.test/?next=ads.test/'), false);
  assert.doesNotMatch(nativeUrlFilter('ads.test'), /\||\(\?:|\[\^/);
});

test('pinned bundled inputs verify and produce deterministic native output', async () => {
  const { texts, manifest } = await readPinnedSources(repositoryRoot);
  assert.equal(manifest.recordedAt, '2026-10-28T08:40:41.824Z');
  assert.equal(Object.keys(texts).length, 14);
  const first = compileRules(texts);
  const second = compileRules(texts);
  assert.deepEqual(first, second);

  assert.ok(first.android.cosmetics['donanimhaber.com']?.includes('.dh-inline-ad'));
  assert.ok(first.android.cosmetics['donanimhaber.com']?.includes('.dh-comments-ad'));
  assert.ok(first.android.cosmetics['donanimhaber.com']?.includes('#primeContainerDetail'));
  assert.equal(first.android.blockedHosts.includes('youtube.com'), false);
  assert.equal(first.android.blockedHosts.includes('googlevideo.com'), false);
  assert.equal(first.ios.network.some((rule) => rule.trigger['url-filter'].includes('youtube\\.com')), false);
  assert.equal(first.ios.network.some((rule) => rule.trigger['url-filter'].includes('googlevideo\\.com')), false);
});

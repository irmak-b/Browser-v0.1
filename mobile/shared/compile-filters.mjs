#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(here, '../..');
const listDir = 'src/main/browser/filter-data/20261028';
const localInputs = {
  'src/main/browser/filter-data/browser-core.txt': 'c38f666ece1b2667162bca2998891614f5a9048d5f2bb4af411be3ca887e170d',
  'src/main/browser/filter-data/youtube-early.json': 'd71d27c1ec2cdb a532b4ce6a72af2e1bc8c9e0437d6f0fe35bc84e89dfd91c08'.replaceAll(' ', ''),
};
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SIMPLE_HOST_BLOCK = /^\|\|([a-z0-9.-]+)\^$/i;
const COSMETIC = /^(.*?)(##|#@#)(.*)$/;
const SAFE_SELECTOR = /^(?:[.#][A-Za-z_][A-Za-z0-9_-]*)(?:\s+(?:[.#][A-Za-z_][A-Za-z0-9_-]*))?$/;

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function addCount(counts, key, amount = 1) {
  counts[key] = (counts[key] ?? 0) + amount;
}

function parseOptions(rule) {
  const index = rule.indexOf('$');
  if (index < 0) return { pattern: rule, options: [] };
  return {
    pattern: rule.slice(0, index),
    options: rule.slice(index + 1).split(',').map((option) => option.trim().toLowerCase()).filter(Boolean),
  };
}

function canonicalRule(rule) {
  const { pattern, options } = parseOptions(rule);
  const kept = options.filter((option) => option !== 'badfilter').sort();
  return `${pattern.toLowerCase()}${kept.length ? `$${kept.join(',')}` : ''}`;
}

function hostFromException(rule) {
  if (!rule.startsWith('@@')) return undefined;
  const { pattern } = parseOptions(rule.slice(2));
  const match = /^\|\|([a-z0-9.-]+)(?:\^|\/|$)/i.exec(pattern);
  if (!match) return undefined;
  const host = match[1].toLowerCase().replace(/\.$/, '');
  return DOMAIN.test(host) ? host : undefined;
}

function parseCosmetic(line, counts, cosmetics, cosmeticExceptions, cosmeticAllExceptions, globalCosmeticExceptions) {
  const match = COSMETIC.exec(line);
  if (!match) return false;
  const domains = match[1].split(',').map((value) => value.trim().toLowerCase());
  const selector = match[3].trim();
  const isException = match[2] === '#@#';
  const unsafeScope = !domains.length || domains.some((domain) => domain.startsWith('~') || !DOMAIN.test(domain));
  if (!SAFE_SELECTOR.test(selector)) {
    if (isException) {
      if (!unsafeScope) for (const domain of domains) cosmeticAllExceptions.add(domain);
    }
    addCount(counts, isException ? 'cosmeticExceptionsComplex' : 'cosmeticSelectorsUnsupported');
    return true;
  }
  if (unsafeScope) {
    if (isException) globalCosmeticExceptions.add(selector);
    addCount(counts, 'cosmeticScopedOrGlobal');
    return true;
  }
  const target = isException ? cosmeticExceptions : cosmetics;
  for (const domain of domains) {
    const selectors = target.get(domain) ?? new Set();
    selectors.add(selector);
    target.set(domain, selectors);
  }
  addCount(counts, isException ? 'cosmeticExceptions' : 'cosmeticCandidates');
  return true;
}

export function nativeUrlFilter(host) {
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `^https?://([a-z0-9.-]*\\.)?${escaped}(:[0-9]+)?/`;
}

function hostChain(host) {
  const labels = host.split('.');
  const chain = [];
  for (let index = 0; index <= labels.length - 2; index += 1) {
    chain.push(labels.slice(index).join('.'));
  }
  return chain;
}

export function compileRules(texts) {
  const counts = {};
  const blockByHost = new Map();
  const exceptionHosts = new Set();
  const exceptions = [];
  const allowedHosts = new Set();
  const cosmetics = new Map();
  const cosmeticExceptions = new Map();
  const cosmeticAllExceptions = new Set();
  const globalCosmeticExceptions = new Set();
  const badFilters = new Set();
  const lines = [];

  for (const [source, text] of Object.entries(texts)) {
    for (const original of text.split(/\r?\n/)) {
      const line = original.trim();
      if (!line || line.startsWith('!') || line.startsWith('[') || line.startsWith('//')) continue;
      if (parseCosmetic(line, counts, cosmetics, cosmeticExceptions, cosmeticAllExceptions, globalCosmeticExceptions)) continue;
      if (line.startsWith('@@')) {
        const host = hostFromException(line);
        if (host) {
          const { pattern, options } = parseOptions(line.slice(2));
          if (options.includes('badfilter')) {
            badFilters.add(canonicalRule(line));
            addCount(counts, 'badfilterDirectives');
          } else exceptions.push({ host, pattern, options, line });
        } else {
          addCount(counts, 'exceptionsUnmappable');
        }
        continue;
      }
      const { pattern, options } = parseOptions(line);
      if (options.includes('badfilter')) {
        badFilters.add(canonicalRule(line));
        addCount(counts, 'badfilterDirectives');
        continue;
      }
      const hostMatch = SIMPLE_HOST_BLOCK.exec(pattern);
      if (!hostMatch) {
        addCount(counts, 'networkSyntaxUnsupported');
        continue;
      }
      const host = hostMatch[1].toLowerCase().replace(/\.$/, '');
      if (!DOMAIN.test(host)) {
        addCount(counts, 'networkHostInvalid');
        continue;
      }
      lines.push({ source, line, pattern, options, host });
    }
  }

  for (const exception of exceptions) {
    if (badFilters.has(canonicalRule(exception.line))) {
      addCount(counts, 'exceptionsBadfiltered');
      continue;
    }
    const isGlobal = /^\|\|[a-z0-9.-]+\^$/i.test(exception.pattern) && exception.options.length === 0;
    if (isGlobal) {
      allowedHosts.add(exception.host);
      exceptionHosts.add(exception.host);
      addCount(counts, 'globalHostExceptions');
    } else {
      const cosmeticOnly = exception.options.length > 0 && exception.options.every((option) => ['elemhide', 'generichide'].includes(option));
      if (!cosmeticOnly) exceptionHosts.add(exception.host);
      addCount(counts, exception.options.some((option) => option.startsWith('domain=')) ? 'scopedExceptions' : 'complexExceptions');
    }
    if (exception.options.some((option) => ['elemhide', 'generichide', 'document'].includes(option))) {
      cosmeticAllExceptions.add(exception.host);
    }
  }

  for (const item of lines) {
    if (badFilters.has(canonicalRule(item.line))) {
      addCount(counts, 'networkBadfiltered');
      continue;
    }
    if (item.options.length) {
      if (item.options.includes('important')) addCount(counts, 'importantRulesSkipped');
      else addCount(counts, 'networkOptionsUnsupported');
      continue;
    }
    addCount(counts, 'networkCandidates');
    blockByHost.set(item.host, (blockByHost.get(item.host) ?? 0) + 1);
  }

  const exceptionCoverage = new Set();
  for (const exceptionHost of exceptionHosts) {
    for (const relatedHost of hostChain(exceptionHost)) exceptionCoverage.add(relatedHost);
  }
  for (const host of blockByHost.keys()) {
    if (exceptionCoverage.has(host) || hostChain(host).some((relatedHost) => exceptionHosts.has(relatedHost))) blockByHost.delete(host);
  }
  const blockedHosts = [...blockByHost.keys()].sort();
  const safeCosmetics = {};
  const cosmeticExceptionCoverage = new Map();
  for (const [exceptionHost, selectors] of cosmeticExceptions) {
    for (const relatedHost of hostChain(exceptionHost)) {
      const values = cosmeticExceptionCoverage.get(relatedHost) ?? new Set();
      for (const selector of selectors) values.add(selector);
      cosmeticExceptionCoverage.set(relatedHost, values);
    }
  }
  const cosmeticAllExceptionCoverage = new Set();
  for (const exceptionHost of cosmeticAllExceptions) {
    for (const relatedHost of hostChain(exceptionHost)) cosmeticAllExceptionCoverage.add(relatedHost);
  }
  for (const [host, selectors] of [...cosmetics.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const chain = hostChain(host);
    const scopedExceptions = new Set([
      ...globalCosmeticExceptions,
      ...chain.flatMap((relatedHost) => [...(cosmeticExceptions.get(relatedHost) ?? [])]),
      ...(cosmeticExceptionCoverage.get(host) ?? []),
    ]);
    const hasWholeDomainException = chain.some((relatedHost) => cosmeticAllExceptions.has(relatedHost)) || cosmeticAllExceptionCoverage.has(host);
    const kept = hasWholeDomainException ? [] : [...selectors].filter((selector) => !scopedExceptions.has(selector)).sort();
    if (kept.length) safeCosmetics[host] = kept;
  }

  const iosNetworkRules = blockedHosts.map((host) => ({
    trigger: { 'url-filter': nativeUrlFilter(host) },
    action: { type: 'block' },
  }));
  const iosCosmeticRules = Object.entries(safeCosmetics).flatMap(([host, selectors]) => selectors.map((selector) => ({
    trigger: { 'url-filter': '.*', 'if-domain': [`*${host}`] },
    action: { type: 'css-display-none', selector },
  })));

  return {
    android: { version: 1, blockedHosts, allowedHosts: [...allowedHosts].sort(), cosmetics: safeCosmetics },
    ios: { network: iosNetworkRules, cosmetics: iosCosmeticRules },
    counts: {
      ...Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
      blockedHosts: blockedHosts.length,
      allowedHosts: allowedHosts.size,
      cosmeticHosts: Object.keys(safeCosmetics).length,
      cosmeticSelectors: Object.values(safeCosmetics).reduce((sum, values) => sum + values.length, 0),
      iosRules: iosNetworkRules.length + iosCosmeticRules.length,
    },
  };
}

export async function readPinnedSources(root = defaultRoot) {
  const manifestPath = path.join(root, listDir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const texts = {};
  for (const entry of manifest.entries.filter((entry) => /^list-\d+\.txt$/.test(entry.name))) {
    const data = await readFile(path.join(root, listDir, entry.name));
    if (data.byteLength !== entry.bytes || sha256(data) !== entry.sha256) {
      throw new Error(`Pinned snapshot verification failed: ${entry.name}`);
    }
    texts[entry.name] = data.toString('utf8');
  }
  for (const [relativePath, expected] of Object.entries(localInputs)) {
    const data = await readFile(path.join(root, relativePath));
    if (sha256(data) !== expected) throw new Error(`Pinned local input verification failed: ${relativePath}`);
    if (relativePath.endsWith('browser-core.txt')) texts['browser-core.txt'] = data.toString('utf8');
  }
  return { texts, manifest };
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function writeChunkedJson(directory, baseName, rules, chunkSize = 8_000) {
  await mkdir(directory, { recursive: true });
  const prefix = `blocker-${baseName}-`;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && new RegExp(`^${prefix}\\d{3}\\.json$`).test(entry.name)) {
      await unlink(path.join(directory, entry.name));
    }
  }
  const files = Math.ceil(rules.length / chunkSize);
  for (let index = 0; index < files; index += 1) {
    const chunk = rules.slice(index * chunkSize, (index + 1) * chunkSize);
    const name = `${prefix}${String(index).padStart(3, '0')}.json`;
    await writeJson(path.join(directory, name), chunk);
  }
  return files;
}

async function writeFilterNotices(directory, root, snapshotDate, platform) {
  const noticeNames = ['EasyList-LICENSE.txt', 'uAssets-LICENSE.txt', 'AdGuard-LICENSE.txt'];
  if (platform === 'ios') {
    noticeNames.push('@ghostery_adblocker-LICENSE.txt', '@ghostery_adblocker-content-LICENSE.txt');
  }
  await mkdir(directory, { recursive: true });
  for (const name of noticeNames) {
    const data = await readFile(path.join(root, 'docs/third-party/adblock', name));
    await writeFile(path.join(directory, name), data);
  }
  const attribution = [
    'Browser Core mobile filter snapshot notices',
    `Source snapshot recorded: ${snapshotDate}`,
    '',
    'EasyList: https://easylist.to/easylist/easylist.txt (GPL-3.0-or-later OR CC-BY-SA-3.0-or-later; this distribution uses GPL-3.0-or-later). See EasyList-LICENSE.txt.',
    'Peter Lowe server list: https://pgl.yoyo.org/adservers/ (snapshot header and policy: https://pgl.yoyo.org/adservers/policy.php).',
    'uBlock Origin filters: https://github.com/uBlockOrigin/uAssets (GPL v3). See uAssets-LICENSE.txt.',
    'AdGuard Turkish filter: https://filters.adtidy.org/extension/ublock/filters/13.txt and https://github.com/AdguardTeam/AdGuardFilters (GPL v3). See AdGuard-LICENSE.txt.',
    ...(platform === 'ios' ? [
      'The iOS YouTube scriptlet preparation uses @ghostery/adblocker 2.20.1 and @ghostery/adblocker-content 2.20.1 (MPL-2.0). See @ghostery_adblocker-LICENSE.txt and @ghostery_adblocker-content-LICENSE.txt.',
    ] : []),
    'Snapshot URLs and SHA-256 values: src/main/browser/filter-data/20261028/manifest.json in the source repository.',
    'Generated native blocker JSON contains only host and safe cosmetic rules. It does not compile or execute the desktop scriptlet resource database.',
    ...(platform === 'android' || platform === 'ios' ? [
      `${platform} also bundles a separate early YouTube scriptlet JSON and wrapper from the local pinned source. youtube-early.json SHA-256: d71d27c1ec2cdba532b4ce6a72af2e1bc8c9e0437d6f0fe35bc84e89dfd91c08; source snapshot and attribution: https://github.com/uBlockOrigin/uAssets (GPL v3; see uAssets-LICENSE.txt).`,
    ] : []),
  ].join('\n');
  await writeFile(path.join(directory, 'FILTER-SOURCES.txt'), `${attribution}\n`, 'utf8');
}

async function main() {
  const [platform, rootArg] = process.argv.slice(2);
  if (!['android', 'ios'].includes(platform)) {
    throw new Error('Usage: node mobile/shared/compile-filters.mjs <android|ios> [repo-root]');
  }
  const root = path.resolve(rootArg ?? process.cwd());
  const { texts, manifest } = await readPinnedSources(root);
  const result = compileRules(texts);
  if (platform === 'android') {
    const assets = path.join(root, 'mobile/android/app/src/main/assets');
    await writeJson(path.join(assets, 'blocker.json'), result.android);
    await writeFilterNotices(assets, root, manifest.recordedAt, platform);
  } else {
    const resources = path.join(root, 'mobile/ios/Sources/BrowserCore/Resources');
    const networkFiles = await writeChunkedJson(resources, 'network', result.ios.network);
    const cosmeticFiles = await writeChunkedJson(resources, 'cosmetics', result.ios.cosmetics);
    await writeFilterNotices(resources, root, manifest.recordedAt, platform);
    result.counts.iosNetworkFiles = networkFiles;
    result.counts.iosCosmeticFiles = cosmeticFiles;
  }
  const report = {
    snapshotDate: manifest.recordedAt,
    sourceFiles: Object.keys(texts).sort(),
    counts: result.counts,
    omittedInputs: ['resources.json (scriptlet resources)', 'youtube-early.json (generated scriptlets)', 'browser-core.txt rules are scriptlets, not native request rules'],
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

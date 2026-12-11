import type { Session } from 'electron';

const maxBytes = 64 * 1024;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function faviconCandidates(page: string, urls: string[]): string[] {
  const origin = new URL(page).origin;
  const candidates = new Set<string>();
  for (const value of urls.slice(0, 8)) {
    if (value.length <= maxBytes * 1.34 && /^data:image\/(?:png|gif|x-icon|vnd\.microsoft\.icon);base64,/i.test(value)) {
      candidates.add(value);
    } else if (value.length <= 2048) {
      try {
        const url = new URL(value);
        if (/^https?:$/.test(url.protocol) && url.origin === origin && !url.username && !url.password) {
          url.hash = '';
          candidates.add(url.href);
        }
      } catch { /* No usable icon URL. */ }
    }
    if (candidates.size === 3) break;
  }
  // Sites sometimes provide only a CDN link, or Chromium reports no custom URL.
  // Try the standard path on the page's own origin without following redirects.
  candidates.add(new URL('/favicon.ico', origin).href);
  return [...candidates];
}

function smallImage(width: number, height: number) {
  return width > 0 && height > 0 && width <= 512 && height <= 512;
}

function rasterMime(bytes: Buffer, allowIcon = true): string | undefined {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(pngHeader) && bytes.toString('ascii', 12, 16) === 'IHDR') {
    if (smallImage(bytes.readUInt32BE(16), bytes.readUInt32BE(20))) return 'image/png';
  } else if (bytes.length >= 10 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) {
    if (smallImage(bytes.readUInt16LE(6), bytes.readUInt16LE(8))) return 'image/gif';
  } else if (allowIcon && bytes.length >= 22 && bytes.readUInt32LE(0) === 0x00010000) {
    const count = bytes.readUInt16LE(4);
    const directoryEnd = 6 + count * 16;
    if (!count || count > 32 || directoryEnd > bytes.length) return;
    for (let entry = 6; entry < directoryEnd; entry += 16) {
      const length = bytes.readUInt32LE(entry + 8), offset = bytes.readUInt32LE(entry + 12);
      if (length < 16 || offset < directoryEnd || offset + length > bytes.length) return;
      const image = bytes.subarray(offset, offset + length);
      if (rasterMime(image, false) === 'image/png') continue;
      if (image.readUInt32LE(0) < 40 || !smallImage(image.readInt32LE(4), Math.abs(image.readInt32LE(8)))) return;
    }
    return 'image/x-icon';
  }
}

async function fetchBytes(session: Session, url: string, signal: AbortSignal) {
  const response = await session.fetch(url, { credentials: 'omit', redirect: 'error', signal });
  if (!response.body) return;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let complete = false;
  try {
    if (!response.ok || Number(response.headers.get('content-length')) > maxBytes
      || /^text\//i.test(response.headers.get('content-type') ?? '')) return;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) { complete = true; return Buffer.concat(chunks, length); }
      length += chunk.value.byteLength;
      if (length > maxBytes) return;
      chunks.push(chunk.value);
    }
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function loadFavicon(session: Session, urls: string[], abort: AbortSignal) {
  for (const url of urls) {
    if (abort.aborted) break;
    try {
      const signal = AbortSignal.any([abort, AbortSignal.timeout(2500)]);
      const bytes = /^data:/i.test(url)
        ? Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
        : await fetchBytes(session, url, signal);
      if (!bytes || bytes.length > maxBytes || signal.aborted) continue;
      const mime = rasterMime(bytes);
      if (mime) return `data:${mime};base64,${bytes.toString('base64')}`;
    } catch { /* Try the next candidate within the same time budget. */ }
  }
}

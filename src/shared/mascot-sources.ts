export const MASCOT_SOURCES = {
  nist: { title: 'NIST · Secure Hash Standard', url: 'https://csrc.nist.gov/pubs/fips/180-4/upd1/final' },
  webcrypto: { title: 'MDN · SubtleCrypto.digest', url: 'https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest' },
  passwords: { title: 'OWASP · Password Storage Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html' },
  http: { title: 'IETF · HTTP Semantics (RFC 9110)', url: 'https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5' },
  electron: { title: 'Electron · Belgeler', url: 'https://www.electronjs.org/docs/latest/' },
  contrast: { title: 'W3C · WCAG renk kontrastı', url: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html' },
  moon: { title: 'NASA · Ay hakkında sık sorulan sorular', url: 'https://science.nasa.gov/moon/top-moon-questions/' },
  workers: { title: 'Cloudflare · Workers AI kota ve fiyatları', url: 'https://developers.cloudflare.com/workers-ai/platform/pricing/' },
} as const;

export type MascotSourceId = keyof typeof MASCOT_SOURCES;

export function isMascotSourceId(value: unknown): value is MascotSourceId {
  return typeof value === 'string' && Object.hasOwn(MASCOT_SOURCES, value);
}

import type { CharacterType } from './character';
import type { Bookmark, BookmarkDraft } from './contracts';

type StarterBookmark = BookmarkDraft & { starterId: `${CharacterType}:${string}` };

export const STARTER_BOOKMARKS = {
  cyber: [
    { starterId: 'cyber:owasp-cheatsheets', title: 'OWASP Cheat Sheet Series', url: 'https://cheatsheetseries.owasp.org/' },
    { starterId: 'cyber:nist-csf', title: 'NIST Cybersecurity Framework', url: 'https://www.nist.gov/cyberframework' },
    { starterId: 'cyber:cisa-advisories', title: 'CISA Güvenlik Duyuruları', url: 'https://www.cisa.gov/news-events/cybersecurity-advisories' },
    { starterId: 'cyber:mdn-security', title: 'MDN Web Güvenliği', url: 'https://developer.mozilla.org/en-US/docs/Web/Security' },
    { starterId: 'cyber:owasp-asvs', title: 'OWASP ASVS', url: 'https://asvs.owasp.org/' },
  ],
  developer: [
    { starterId: 'developer:mdn', title: 'MDN Web Docs', url: 'https://developer.mozilla.org/en-US/' },
    { starterId: 'developer:react', title: 'React Belgeleri', url: 'https://react.dev/learn' },
    { starterId: 'developer:git', title: 'Git Dokümantasyonu', url: 'https://git-scm.com/docs' },
    { starterId: 'developer:typescript', title: 'TypeScript El Kitabı', url: 'https://www.typescriptlang.org/docs/handbook/intro.html' },
    { starterId: 'developer:node', title: 'Node.js API Belgeleri', url: 'https://nodejs.org/api/' },
  ],
  creational: [
    { starterId: 'creational:google-fonts', title: 'Google Fonts', url: 'https://fonts.google.com/' },
    { starterId: 'creational:coolors', title: 'Coolors Renk Paletleri', url: 'https://coolors.co/' },
    { starterId: 'creational:unsplash', title: 'Unsplash', url: 'https://unsplash.com/' },
    { starterId: 'creational:figma', title: 'Figma Community', url: 'https://www.figma.com/community' },
    { starterId: 'creational:squoosh', title: 'Squoosh Görsel Sıkıştırma', url: 'https://squoosh.app/' },
  ],
} as const satisfies Record<CharacterType, readonly StarterBookmark[]>;

export function missingStarterBookmarks(persona: CharacterType, entries: readonly Bookmark[]) {
  const ids = new Set(entries.map(entry => entry.starterId));
  const addresses = new Set(entries.map(entry => entry.url));
  return STARTER_BOOKMARKS[persona].filter(entry => !ids.has(entry.starterId) && !addresses.has(entry.url));
}

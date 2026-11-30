import { CHARACTER_TYPES, CharacterType, type CharacterProfile } from '../../shared/character';

const KEY = 'browser.characterProfile';

const FORCE_CHARACTER: CharacterType | null = 'creational'; // GEÇİCİ: tema denemesi, bitince null yap


export function loadProfile(): CharacterProfile | null {
  if (FORCE_CHARACTER) return { character: FORCE_CHARACTER, createdAtUtc: '' };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CharacterProfile>;
    return CHARACTER_TYPES.includes(value.character as never) && typeof value.createdAtUtc === 'string'
      ? (value as CharacterProfile) : null;
  } catch { return null; }
}

export function saveProfile(profile: CharacterProfile): void {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* backend gelene kadar sessiz */ }
}
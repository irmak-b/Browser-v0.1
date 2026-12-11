export const CHARACTER_TYPES = ['creational', 'cyber', 'developer'] as const;
export type CharacterType = (typeof CHARACTER_TYPES)[number];
export type PersonaPreference = CharacterType | 'default';

export function isPersonaPreference(value: unknown): value is PersonaPreference {
  return value === 'default' || CHARACTER_TYPES.some(character => character === value);
}

import { isPersonaPreference, type PersonaPreference } from '../../shared/character';
import { readPreference, writePreference } from './preference-file';

export function readPersona(file: string) {
  return readPreference(file, isPersonaPreference);
}

export function writePersona(file: string, preference: PersonaPreference) {
  return writePreference(file, preference);
}

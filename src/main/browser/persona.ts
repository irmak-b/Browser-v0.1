import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { isPersonaPreference, type PersonaPreference } from '../../shared/character';

export async function readPersona(file: string): Promise<PersonaPreference | null> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const value: unknown = JSON.parse(raw);
    return isPersonaPreference(value) ? value : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export async function writePersona(file: string, preference: PersonaPreference): Promise<PersonaPreference> {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(preference), { flag: 'wx' });
    await rename(temporary, file);
    return preference;
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

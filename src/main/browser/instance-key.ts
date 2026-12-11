import { createHash } from 'node:crypto';
import { join, win32 } from 'node:path';

// An installation owns one writer across upgrades. Scoped test copies use
// temporary bookmark files and cannot access the ordinary installation's data.
export function instancePaths(temp: string, appData: string, appPath: string, scope?: string) {
  const namespace = scope && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(scope) ? scope.toLowerCase() : '';
  const path = win32.resolve(appPath).toLowerCase();
  const digest = createHash('sha256').update(JSON.stringify([path, namespace])).digest('hex').slice(0, 32);
  return {
    lockRoot: join(temp, `BrowserCore-instance-${digest}`),
    bookmarks: join(namespace ? temp : appData, 'BrowserCore-bookmarks', digest),
    vault: join(namespace ? temp : appData, 'BrowserCore-vault', digest),
    persona: join(namespace ? temp : appData, 'BrowserCore-preferences', digest, 'persona.json'),
    scoped: namespace.length > 0,
  };
}

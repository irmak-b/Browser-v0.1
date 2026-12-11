import { createHash } from 'node:crypto';
import { join, win32 } from 'node:path';

function installationKeyPath(appPath: string) {
  const path = win32.resolve(appPath).toLowerCase();
  const resources = win32.dirname(path);
  if (win32.basename(path) !== 'app' || win32.basename(resources) !== 'resources') return path;
  const directory = win32.dirname(resources);
  const name = win32.basename(directory);
  // The renamed Windows folders reuse the lock and encrypted/local files of
  // their predecessor in the same parent. Other installations stay separate.
  const legacyName = name === 'wizuard' ? 'browsercore'
    : /^wizuard_v1\.0\.23\.\d+_windows_x64$/.test(name) ? 'browsercore_v1.0.23.0_windows_x64' : undefined;
  return legacyName ? win32.join(win32.dirname(directory), legacyName, 'resources', 'app') : path;
}

// An installation owns one writer across upgrades. Scoped test copies use
// temporary bookmark files and cannot access the ordinary installation's data.
export function instancePaths(temp: string, appData: string, appPath: string, scope?: string) {
  const namespace = scope && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(scope) ? scope.toLowerCase() : '';
  const path = installationKeyPath(appPath);
  const digest = createHash('sha256').update(JSON.stringify([path, namespace])).digest('hex').slice(0, 32);
  const preferences = join(namespace ? temp : appData, 'BrowserCore-preferences', digest);
  return {
    lockRoot: join(temp, `BrowserCore-instance-${digest}`),
    bookmarks: join(namespace ? temp : appData, 'BrowserCore-bookmarks', digest),
    vault: join(namespace ? temp : appData, 'BrowserCore-vault', digest),
    persona: join(preferences, 'persona.json'),
    theme: join(preferences, 'theme.json'),
    scoped: namespace.length > 0,
  };
}

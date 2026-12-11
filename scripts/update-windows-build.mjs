import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.platform === 'win32') {
  const script = fileURLToPath(new URL('./package-windows.ps1', import.meta.url));
  const args = ['-NoProfile', '-NonInteractive', '-File', script, '-Latest'];
  let result = spawnSync('pwsh.exe', args, { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') result = spawnSync('powershell.exe', args, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
}

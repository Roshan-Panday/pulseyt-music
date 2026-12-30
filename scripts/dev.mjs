import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function runCommand(cmd, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWin,
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} exited with code ${code}`));
    });
  });
}

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

async function main() {
  console.log('[dev] Compiling Electron main & preload TypeScript...');
  await runCommand(npmCmd, ['run', 'build:electron'], 'build:electron');

  console.log('[dev] Starting Vite dev server...');
  const viteProc = spawn(npxCmd, ['vite', '--port', '5173', '--strictPort'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });

  const tscWatch = spawn(npxCmd, ['tsc', '-p', 'tsconfig.electron.json', '--watch', '--preserveWatchOutput'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });

  let electronProc = null;

  const cleanup = () => {
    if (electronProc && !electronProc.killed) electronProc.kill();
    if (!viteProc.killed) viteProc.kill();
    if (!tscWatch.killed) tscWatch.kill();
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  try {
    await waitForServer('http://localhost:5173');
    console.log('[dev] Vite ready. Launching PulseYT Music...');

    electronProc = spawn(npxCmd, ['electron', '.'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWin,
      env: {
        ...process.env,
        VITE_DEV_SERVER_URL: 'http://localhost:5173',
      },
    });

    electronProc.on('exit', (code) => {
      cleanup();
      process.exit(code ?? 0);
    });
  } catch (err) {
    console.error('[dev] Failed to start:', err);
    cleanup();
    process.exit(1);
  }
}

main();

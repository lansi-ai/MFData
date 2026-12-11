import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const tscPath = require.resolve('typescript/bin/tsc');

async function start() {
  const server = await createServer({ configFile: './vite.config.ts' });
  await server.listen();

  let electron;
  let restartRequested = false;
  let compiling = false;
  let changed = false;
  let timer;
  let watchdog;
  let stopping = false;
  const sourceWatcher = watch('./electron', (_event, filename) => {
    if (!filename || filename.endsWith('.ts')) {
      changed = true;
      clearTimeout(timer);
      timer = setTimeout(rebuild, 200);
    }
  });

  async function stop() {
    if (stopping) return;
    stopping = true;
    sourceWatcher.close();
    clearTimeout(timer);
    clearTimeout(watchdog);
    await server.close();
  }

  function launch() {
    electron = spawn(electronPath, ['.'], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      env: {
        ...process.env,
        VITE_DEV_SERVER_URL: server.resolvedUrls.local[0],
        BEE_DEV_MANAGED: '1',
      },
    });
    electron.on('error', async (error) => {
      console.error(error.message);
      process.exitCode = 1;
      await stop();
    });
    electron.once('exit', async () => {
      clearTimeout(watchdog);
      if (restartRequested && !stopping) {
        restartRequested = false;
        launch();
        if (changed) void rebuild();
      } else {
        await stop();
      }
    });
  }

  async function rebuild() {
    if (compiling || restartRequested || stopping || !changed) return;
    compiling = true;
    changed = false;
    const successful = await new Promise((resolve) => {
      const tsc = spawn(process.execPath, [tscPath, '-p', 'tsconfig.node.json'], { stdio: 'inherit' });
      tsc.on('error', (error) => {
        console.error(error.message);
        resolve(false);
      });
      tsc.on('close', (code) => resolve(code === 0));
    });
    compiling = false;
    if (changed) return rebuild();
    if (!successful || stopping || !electron?.connected) return;

    restartRequested = true;
    watchdog = setTimeout(() => {
      console.warn('Electron is still exiting. The desktop window will reopen when it has stopped.');
    }, 8000);
    electron.send({ type: 'restart-development-window' }, (error) => {
      if (error) {
        clearTimeout(watchdog);
        restartRequested = false;
        console.warn(error.message);
      }
    });
  }

  launch();
}

start().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

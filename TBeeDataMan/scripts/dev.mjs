import { spawn } from 'child_process';
import { createServer } from 'vite';

async function start() {
  const server = await createServer({ configFile: './vite.config.ts' });
  await server.listen();

  const electron = spawn('npx', ['electron', '.'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_SERVER_URL: `http://localhost:5173` },
    shell: true,
  });

  electron.on('close', () => {
    server.close();
    process.exit();
  });
}

start();

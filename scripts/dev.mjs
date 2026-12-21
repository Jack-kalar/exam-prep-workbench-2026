import { spawn } from 'node:child_process';

const server = spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit' });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, LOCAL_NODE_SERVER: '1' },
});

function shutdown() {
  server.kill();
  vite.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

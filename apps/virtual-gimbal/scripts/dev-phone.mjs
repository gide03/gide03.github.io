// Starts the dev server with HTTPS on the LAN, so a phone on the same network can open it.
// The certificate is self-signed: the phone shows a warning once.
import { spawn } from 'node:child_process';

spawn('npx', ['vite'], { stdio: 'inherit', shell: true, env: { ...process.env, GIMBAL_HTTPS: '1' } })
  .on('exit', code => process.exit(code ?? 0));

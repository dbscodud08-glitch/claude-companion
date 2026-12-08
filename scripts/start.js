#!/usr/bin/env node
// `npm start`: launch the widget in the background, detached from the terminal,
// so closing the terminal window does not close the widget.
// Use `npm run dev` to run in the foreground with logs.
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..');
const electron = require('electron'); // resolves to the Electron binary path

function isRunning() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 47474, path: '/healthz', timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

(async () => {
  if (await isRunning()) {
    console.log('위젯이 이미 켜져 있어요.');
    return;
  }
  const child = spawn(electron, ['.'], { cwd: root, detached: true, stdio: 'ignore' });
  child.unref();
  console.log('위젯을 켰어요. 이제 터미널을 닫아도 돼요. (끄기: 캐릭터 우클릭 → Quit)');
})();

const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const startServer = require('./server');
const config = require('./config');

// Prefer iTerm/Warp/Hyper if installed; fall back to default Terminal.
function openTerminalApp() {
  const cmd = 'open -a iTerm 2>/dev/null || open -a Warp 2>/dev/null || open -a Hyper 2>/dev/null || open -a Terminal';
  exec(cmd, () => {});
}

function showCharacterContextMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Terminal',
      click: () => openTerminalApp(),
    },
    {
      label: 'Reset Position',
      click: () => { if (win) win.setBounds(getInitialBounds()); },
    },
    { label: '캐릭터 맞추기', submenu: characterTuneSubmenu() },
    { label: '캐릭터 동작 테스트', submenu: characterActivityTestSubmenu() },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => app.quit(),
    },
  ]);
  if (win) menu.popup({ window: win });
}

let win = null;
let tray = null;
let serverApi = null;

// Character facing/framing. Loaded from ~/.claude-companion/character.config.json
// (falls back to defaults), nudged live via the tray menu, and saved back there.
let poseState = { ...config.CHARACTER_DEFAULT_POSE };

function loadPose() {
  try {
    if (fs.existsSync(config.CHARACTER_CONFIG)) {
      const j = JSON.parse(fs.readFileSync(config.CHARACTER_CONFIG, 'utf8'));
      poseState = { ...config.CHARACTER_DEFAULT_POSE, ...j };
    }
  } catch (e) {
    console.error('[companion] character.config.json 읽기 실패 — 기본값 사용:', e.message);
  }
}

function sendPose() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('companion-event', { type: 'pose', ...poseState });
  }
}

function savePose() {
  try {
    if (!fs.existsSync(config.STATE_DIR)) fs.mkdirSync(config.STATE_DIR, { recursive: true });
    fs.writeFileSync(config.CHARACTER_CONFIG, JSON.stringify(poseState, null, 2) + '\n');
    console.log('[companion] 캐릭터 포즈 저장됨:', config.CHARACTER_CONFIG);
  } catch (e) {
    console.error('[companion] 포즈 저장 실패:', e.message);
  }
}

function nudgePose({ yawDeg = 0, pitchDeg = 0, zoom = 0 }) {
  poseState = {
    yawDeg: poseState.yawDeg + yawDeg,
    pitchDeg: poseState.pitchDeg + pitchDeg,
    zoom: Math.max(0.3, Math.min(3, poseState.zoom + zoom)),
  };
  sendPose();
}

// Send a manual activity trigger to the renderer (used by the test submenu).
function sendActivity(name) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('companion-event', { type: 'activity', name });
  }
}

// "Test motion" submenu — manual triggers for the activity states.
function characterActivityTestSubmenu() {
  return [
    { label: '대기 (idle)', click: () => sendActivity('idle') },
    { label: '작업 중 (working)', click: () => sendActivity('working') },
    { label: '답변 대기 (waiting)', click: () => sendActivity('waiting') },
    { label: '완료 (done)', click: () => sendActivity('done') },
    { type: 'separator' },
    { label: '점프! (한 번)', click: () => sendActivity('jump') },
  ];
}

// Shared "adjust character" submenu used by both the tray and the right-click menu.
function characterTuneSubmenu() {
  return [
    { label: '← 왼쪽으로 회전', click: () => nudgePose({ yawDeg: -15 }) },
    { label: '→ 오른쪽으로 회전', click: () => nudgePose({ yawDeg: 15 }) },
    { label: '＋ 확대', click: () => nudgePose({ zoom: 0.1 }) },
    { label: '－ 축소', click: () => nudgePose({ zoom: -0.1 }) },
    { label: '↑ 위에서 보기', click: () => nudgePose({ pitchDeg: 3 }) },
    { label: '↓ 정면으로', click: () => nudgePose({ pitchDeg: -3 }) },
    { type: 'separator' },
    { label: '기본값으로 되돌리기', click: () => { poseState = { ...config.CHARACTER_DEFAULT_POSE }; sendPose(); } },
    { label: '✅ 지금 모습으로 저장', click: () => savePose() },
  ];
}

function getInitialBounds() {
  const display = screen.getPrimaryDisplay();
  const { bounds } = display;
  const width = config.CHARACTER_WIDTH + 24;
  const height = config.CHARACTER_HEIGHT + 16;
  return {
    x: bounds.x + bounds.width - width - 8,
    y: bounds.y + bounds.height - height - 4,
    width,
    height,
  };
}

function clampToScreen(x, y, w, h) {
  const display = screen.getDisplayMatching({ x, y, width: w, height: h });
  const b = display.bounds;
  const cx = Math.max(b.x, Math.min(b.x + b.width - w, x));
  const cy = Math.max(b.y, Math.min(b.y + b.height - h, y));
  return [cx, cy];
}

function createWindow() {
  const bounds = getInitialBounds();
  win = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: true,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    type: 'panel',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      devTools: false, // 위젯 창이 개발자 창(DevTools)으로 바뀌지 않도록 비활성화
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, 'screen-saver');

  // Safety net: even if DevTools is somehow triggered (shortcut/menu), close it
  // immediately so the transparent widget window never gets replaced by it.
  win.webContents.on('devtools-opened', () => {
    win.webContents.closeDevTools();
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
    sendPose(); // apply saved/default facing & framing
  });

  // Keep the tray label ("위젯 숨기기" ↔ "위젯 보이기") in sync with the actual
  // window visibility. ready-to-show → win.show() fires 'show' asynchronously
  // after the tray menu is first built, so without this the label stays stuck
  // on "위젯 보이기" even while the character is on screen.
  win.on('show', () => refreshTrayMenu());
  win.on('hide', () => refreshTrayMenu());

  win.on('closed', () => {
    win = null;
    refreshTrayMenu();
  });
}

// Draw a small paw template icon as a raw RGBA bitmap so the menu-bar icon
// renders reliably (an empty image + emoji title doesn't always show up).
// Template images use the alpha channel only; macOS tints it for light/dark bars.
function makePawImage() {
  const W = 16, H = 16, scale = 2;
  const px = W * scale, py = H * scale;
  const buf = Buffer.alloc(px * py * 4, 0);
  // ellipses in logical (0..16) space: [cx, cy, rx, ry]
  const blobs = [
    [8, 11, 4.6, 3.8],  // main pad
    [3.2, 6.5, 1.9, 2.2], // toe
    [6.6, 4.2, 1.9, 2.3], // toe
    [10.0, 4.2, 1.9, 2.3], // toe
    [13.0, 6.5, 1.9, 2.2], // toe
  ];
  for (let y = 0; y < py; y++) {
    for (let x = 0; x < px; x++) {
      const lx = x / scale, ly = y / scale;
      let inside = false;
      for (const [cx, cy, rx, ry] of blobs) {
        const dx = (lx - cx) / rx, dy = (ly - cy) / ry;
        if (dx * dx + dy * dy <= 1) { inside = true; break; }
      }
      if (inside) {
        const i = (y * px + x) * 4;
        buf[i] = 0; buf[i + 1] = 0; buf[i + 2] = 0; buf[i + 3] = 255;
      }
    }
  }
  const img = nativeImage.createFromBuffer(
    buf,
    { width: px, height: py, scaleFactor: scale }
  );
  img.setTemplateImage(true);
  return img;
}

function createTray() {
  let image;
  try {
    image = makePawImage();
  } catch (e) {
    console.error('[companion] 트레이 아이콘 생성 실패, 이모지로 대체:', e.message);
    image = nativeImage.createEmpty();
  }
  tray = new Tray(image);
  if (image.isEmpty()) tray.setTitle('🐾');
  tray.setToolTip('claude-companion');
  refreshTrayMenu();
  console.log('[companion] 트레이 생성됨 (메뉴바 아이콘)');
}

function isWidgetVisible() {
  return !!(win && !win.isDestroyed() && win.isVisible());
}

// Show/hide the widget without quitting — the tray icon stays in the menu bar
// so the user can bring the character back any time.
function showWidget() {
  if (win && !win.isDestroyed()) {
    win.show();
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    createWindow();
  }
  refreshTrayMenu();
}

function hideWidget() {
  if (win && !win.isDestroyed()) win.hide();
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const menu = Menu.buildFromTemplate([
    {
      label: isWidgetVisible() ? '위젯 숨기기' : '위젯 보이기',
      click: () => { isWidgetVisible() ? hideWidget() : showWidget(); },
    },
    { type: 'separator' },
    {
      label: 'Open Terminal',
      click: () => openTerminalApp(),
    },
    {
      label: 'Reset Position',
      click: () => {
        if (win) win.setBounds(getInitialBounds());
      },
    },
    { label: '캐릭터 맞추기', submenu: characterTuneSubmenu() },
    { label: '캐릭터 동작 테스트', submenu: characterActivityTestSubmenu() },
    { type: 'separator' },
    {
      label: 'Test Bubble',
      click: () => {
        if (win) {
          win.webContents.send('companion-event', {
            type: 'message',
            text: '안녕! 나는 테스트 캐릭터야 🐱',
            mood: 'happy',
          });
        }
      },
    },
    {
      label: 'Test Question',
      click: () => {
        if (win) {
          win.webContents.send('companion-event', {
            type: 'question',
            requestId: 'test-' + Date.now(),
            question: '뭐 먹을까?',
            options: [
              { id: '0', label: '피자' },
              { id: '1', label: '치킨' },
              { id: '2', label: '샐러드' },
            ],
          });
        }
      },
    },
    { type: 'separator' },
    {
      label: `Server: localhost:${config.PORT}`,
      enabled: false,
    },
    {
      label: 'Quit',
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

// IPC: renderer → main

// Dynamic window resize. Pin the BOTTOM-RIGHT corner so the character — which
// is anchored to that corner in the layout — keeps a fixed on-screen position.
// The bubble grows up and to the left without nudging the character.
ipcMain.on('companion-resize', (_evt, payload) => {
  if (!win) return;
  const { width, height, animate } = payload || {};
  if (!width || !height) return;
  const [x, y] = win.getPosition();
  const [w, h] = win.getSize();
  const right = x + w;
  const bottom = y + h;
  const newX = right - width;
  const newY = bottom - height;
  // Clamp to screen so the widget can't slide off an edge while expanding
  const [cx, cy] = clampToScreen(newX, newY, width, height);
  // `animate` (macOS) tweens the bounds change for a smooth hover-expand.
  win.setBounds({ x: cx, y: cy, width, height }, !!animate);
});

// Renderer is sandboxed and the page is loaded over file://, so it can neither
// require('fs') nor fetch() a local .glb. Read the model here and hand the
// bytes over IPC; the renderer parses them with GLTFLoader.parse().
ipcMain.handle('companion-get-model', async () => {
  // Prefer a user-supplied model (~/.claude-companion/character.glb); otherwise
  // use the bundled one. Lets anyone swap the character without touching code.
  const bundled = path.join(__dirname, '..', 'renderer', 'assets', 'character.glb');
  const modelPath = fs.existsSync(config.MODEL_OVERRIDE) ? config.MODEL_OVERRIDE : bundled;
  const buf = await fs.promises.readFile(modelPath);
  // Return a transferable ArrayBuffer slice (avoids sending the whole pool).
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});

// Renderer pulls the current pose once its IPC listener is ready, instead of
// main pushing it at 'ready-to-show' — that push could fire before the
// renderer (loading three.js as ES modules) had attached its listener yet,
// silently dropping the startup pose.
ipcMain.handle('companion-get-pose', () => poseState);

ipcMain.on('companion-answer', (_evt, payload) => {
  if (serverApi) serverApi.resolveAnswer(payload);
});

ipcMain.on('companion-open-terminal', () => {
  openTerminalApp();
});

ipcMain.on('companion-context-menu', () => {
  showCharacterContextMenu();
});

app.whenReady().then(() => {
  if (!fs.existsSync(config.STATE_DIR)) {
    fs.mkdirSync(config.STATE_DIR, { recursive: true });
  }
  loadPose();
  createWindow();
  createTray();
  serverApi = startServer({
    port: config.PORT,
    onEvent: (event) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('companion-event', event);
      }
    },
  });
});

app.on('window-all-closed', (e) => {
  // Keep running in tray
  e.preventDefault();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

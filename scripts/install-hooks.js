#!/usr/bin/env node
/**
 * Installs (or uninstalls) the claude-companion hooks into ~/.claude/settings.json.
 *
 * Usage:
 *   node scripts/install-hooks.js
 *   node scripts/install-hooks.js --uninstall
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const SETTINGS_PATH = path.join(os.homedir(), '.claude', 'settings.json');
const HOOK_SCRIPT = path.resolve(__dirname, '..', 'hooks', 'companion-hook.js');
const NODE_BIN = process.execPath; // current node binary
const MARKER = '__companionHook__';

const events = [
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'SubagentStop',
  'SessionStart',
];

function loadSettings() {
  if (!fs.existsSync(SETTINGS_PATH)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(SETTINGS_PATH, 'utf8');
    return raw.trim() ? JSON.parse(raw) : {};
  } catch (err) {
    console.error(`[install-hooks] ${SETTINGS_PATH} 읽기 실패:`, err.message);
    console.error('파일이 손상되었을 수 있어요. 직접 확인 후 다시 시도해 주세요.');
    process.exit(1);
  }
}

function saveSettings(settings) {
  const dir = path.dirname(SETTINGS_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Backup once
  if (fs.existsSync(SETTINGS_PATH)) {
    const bak = SETTINGS_PATH + '.bak.' + Date.now();
    fs.copyFileSync(SETTINGS_PATH, bak);
    console.log(`[install-hooks] 백업 생성: ${bak}`);
  }
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2) + '\n', 'utf8');
}

function makeHookEntry() {
  return {
    type: 'command',
    command: `${NODE_BIN} ${HOOK_SCRIPT} ${'$CLAUDE_HOOK_EVENT_NAME' /* literal env var */}`,
    [MARKER]: true,
  };
}

function uninstall(settings) {
  if (!settings.hooks) return settings;
  for (const event of Object.keys(settings.hooks)) {
    const matchers = settings.hooks[event];
    if (!Array.isArray(matchers)) continue;
    for (const m of matchers) {
      if (Array.isArray(m.hooks)) {
        m.hooks = m.hooks.filter((h) => !h[MARKER]);
      }
    }
    settings.hooks[event] = matchers.filter((m) => Array.isArray(m.hooks) && m.hooks.length > 0);
    if (settings.hooks[event].length === 0) delete settings.hooks[event];
  }
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks;
  return settings;
}

function install(settings) {
  if (!settings.hooks) settings.hooks = {};

  for (const event of events) {
    if (!Array.isArray(settings.hooks[event])) {
      settings.hooks[event] = [];
    }
    // Find or create a wildcard matcher entry
    let entry = settings.hooks[event].find((m) => m.matcher === '*' || !m.matcher);
    if (!entry) {
      entry = { matcher: '*', hooks: [] };
      settings.hooks[event].push(entry);
    }
    if (!Array.isArray(entry.hooks)) entry.hooks = [];
    // Remove any old companion hook
    entry.hooks = entry.hooks.filter((h) => !h[MARKER]);
    // Hard-code event name instead of $CLAUDE_HOOK_EVENT_NAME for compatibility
    entry.hooks.push({
      type: 'command',
      command: `${NODE_BIN} ${HOOK_SCRIPT} ${event}`,
      [MARKER]: true,
    });
  }
  return settings;
}

const args = process.argv.slice(2);
const isUninstall = args.includes('--uninstall') || args.includes('-u');

let settings = loadSettings();
if (isUninstall) {
  settings = uninstall(settings);
  saveSettings(settings);
  console.log('✅ claude-companion hooks 제거 완료');
} else {
  // Always uninstall stale entries first, then install fresh
  settings = uninstall(settings);
  settings = install(settings);
  saveSettings(settings);
  console.log('✅ claude-companion hooks 설치 완료');
  console.log(`   설정 파일: ${SETTINGS_PATH}`);
  console.log(`   훅 스크립트: ${HOOK_SCRIPT}`);
  console.log(`   Node: ${NODE_BIN}`);
  console.log('');
  console.log('다음에 Claude Code를 실행하면 위젯 서버(http://127.0.0.1:47474)로 이벤트가 전송됩니다.');
  console.log('미리 \"npm start\"로 위젯을 띄워두세요.');
}

#!/usr/bin/env node
/**
 * Unified Claude Code hook for claude-companion.
 *
 * Usage (configured in ~/.claude/settings.json):
 *   node /path/to/hooks/companion-hook.js <HookEventName>
 *
 * Reads hook payload from stdin (JSON), dispatches to the local Electron widget
 * HTTP server (default localhost:47474), and prints any required decision JSON
 * to stdout.
 *
 * Status semantics:
 *   - 'status'  : current verb (e.g. "Reading foo.js…") — widget appends a live timer
 *   - 'message' : ephemeral toast (auto-hide)
 *   - 'question': AskUserQuestion redirected to widget (1/2/3 buttons)
 *   - 'done'    : end of a Claude Code response — widget clears the timer
 *   - 'hide'    : hide the bubble immediately
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = parseInt(process.env.COMPANION_PORT || '47474', 10);
const HOST = '127.0.0.1';

const eventName = process.argv[2] || 'Unknown';

// When this flag file exists, every tool's permission decision is routed to the
// widget (allow/deny) instead of the terminal. Absent = normal behaviour (just
// show live status). Delete the file to instantly disable (kill switch).
const PERMISSION_FLAG = path.join(os.homedir(), '.claude-companion', 'ask-permission');
function permissionPromptsEnabled() {
  if (process.env.COMPANION_ASK_PERMISSION === '1') return true;
  try { return fs.existsSync(PERMISSION_FLAG); } catch { return false; }
}

// Token-recharge wait state. Hooks are stateless (fresh process each call), so
// the "waiting for tokens" state is persisted in a flag file. Set when a
// usage/rate-limit notification arrives; cleared (with a "충전 완료" notice) the
// next time real work resumes.
const TOKEN_WAIT_FLAG = path.join(os.homedir(), '.claude-companion', 'token-wait');

// A notification that means Claude is paused because the usage/rate limit was
// hit — i.e. waiting for tokens to recharge. (Distinguished from permission /
// "waiting for your input" notifications, which must NOT trigger this.)
function looksLikeTokenWait(text) {
  if (!text) return false;
  const s = String(text);
  if (/permission|approve|waiting for your input|입력|승인|권한/i.test(s)) return false;
  return /usage limit|rate limit|limit reached|limit will reset|will reset at|resets? at|out of (tokens|credit|quota)|run out|quota|insufficient (credit|token)|토큰|충전|사용량|한도/i.test(s);
}

function inTokenWait() {
  try { return fs.existsSync(TOKEN_WAIT_FLAG); } catch { return false; }
}
function setTokenWait(on) {
  try {
    if (on) fs.writeFileSync(TOKEN_WAIT_FLAG, String(Date.now()));
    else if (fs.existsSync(TOKEN_WAIT_FLAG)) fs.unlinkSync(TOKEN_WAIT_FLAG);
  } catch { /* ignore */ }
}

// If we were waiting on a token recharge and real work just resumed, announce
// completion once and clear the wait state. Call at the start of "work resumed"
// hooks (UserPromptSubmit / PreToolUse).
async function announceTokenRechargedIfNeeded() {
  if (!inTokenWait()) return;
  setTokenWait(false);
  await fire({ type: 'token-done', text: '✅ 토큰 충전 완료!' });
}

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
    setTimeout(() => resolve(data), 800);
  });
}

function postJson(pathName, body, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request({
      host: HOST,
      port: PORT,
      path: pathName,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      timeout: timeoutMs,
    }, (res) => {
      let chunks = '';
      res.on('data', (c) => { chunks += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: chunks ? JSON.parse(chunks) : null }); }
        catch { resolve({ status: res.statusCode, body: chunks }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.write(payload);
    req.end();
  });
}

function fire(event) {
  return postJson('/event', event, 1500).catch(() => null);
}

function basename(p) {
  if (!p) return '';
  return path.basename(String(p));
}

function truncate(s, n) {
  if (!s) return '';
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function describeTool(toolName, input) {
  switch (toolName) {
    case 'Read':       return `Reading ${truncate(basename(input.file_path), 22)}…`;
    case 'Write':      return `Writing ${truncate(basename(input.file_path), 22)}…`;
    case 'Edit':       return `Editing ${truncate(basename(input.file_path), 22)}…`;
    case 'MultiEdit':  return `Editing ${truncate(basename(input.file_path), 22)}…`;
    case 'NotebookEdit': return `Editing ${truncate(basename(input.notebook_path), 22)}…`;
    case 'Bash':       return `Running ${truncate(input.description || input.command, 22)}…`;
    case 'WebFetch':   return `Fetching url…`;
    case 'WebSearch':  return `Searching “${truncate(input.query, 18)}”…`;
    case 'Agent':      return `Delegating ${truncate(input.subagent_type || input.description, 18)}…`;
    case 'Grep':       return `Grepping “${truncate(input.pattern, 18)}”…`;
    case 'Glob':       return `Globbing ${truncate(input.pattern, 22)}…`;
    case 'TodoWrite':  return `Updating tasks…`;
    case 'Skill':      return `Loading ${truncate(input.skill, 18)} skill…`;
    default:           return `${toolName}…`;
  }
}

async function handleNotification(payload) {
  const text = payload.message || payload.notification?.message || 'Claude이 알림을 보냈어!';
  // Out of tokens / rate-limited → show a persistent "충전 중" notice instead of
  // a normal toast, and remember the wait so we can announce completion later.
  if (looksLikeTokenWait(text)) {
    setTokenWait(true);
    await fire({ type: 'token-wait', text: '🔋 토큰 충전 중…' });
    return;
  }
  await fire({ type: 'message', text: '🔔 ' + truncate(text, 80), mood: 'happy' });
}

async function handleUserPromptSubmit(payload) {
  await announceTokenRechargedIfNeeded();
  // Start the "session" timer. No playful filler — only real work status is
  // shown. PreToolUse overwrites the verb as tools run; the timer keeps ticking.
  await fire({ type: 'status', text: '생각 중…', mood: 'thinking' });
}

// Bash commands that genuinely need a human decision: destructive, privileged,
// network, package-mutating, or output-clobbering. Anything matching prompts the
// widget; everything else (safe bash + all other tools) is auto-approved.
// Patterns are matched anywhere in the command string so compound commands
// (a && rm -rf b) are still caught.
const DANGEROUS_BASH_PATTERNS = [
  /\brm\b/,                       // remove files (incl. rm -rf)
  /\brmdir\b/,
  /\bmv\b/,                       // move/rename (can clobber)
  /\bdd\b/,
  /\bmkfs\b/, /\bfdisk\b/,
  /\btruncate\b/,
  /\bshred\b/,
  /\bsudo\b/, /\bsu\b/, /\bdoas\b/,
  /\bchmod\b/, /\bchown\b/, /\bchgrp\b/,
  /\bkill(all)?\b/, /\bpkill\b/,
  /\bshutdown\b/, /\breboot\b/, /\bhalt\b/,
  /\blaunchctl\b/,
  /\bdefaults\s+write\b/,
  /\bcurl\b/, /\bwget\b/,         // network fetch
  /\bssh\b/, /\bscp\b/, /\brsync\b/,
  /\bgit\s+(push|reset|clean|rebase|checkout|branch\s+-D|commit)\b/,
  /\b(npm|yarn|pnpm|bun|brew|pip3?|gem|cargo|apt|apt-get|yum|dnf)\s+(install|uninstall|remove|rm|add|update|upgrade)\b/,
  /\bnpx\b/,
  />>?/,                          // output redirection (overwrite/append a file)
];

function isDangerousBash(input) {
  const cmd = String(input.command || '');
  if (!cmd) return false;
  return DANGEROUS_BASH_PATTERNS.some((re) => re.test(cmd));
}

function allowDecision(reason) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'allow',
      permissionDecisionReason: reason,
    },
  };
}

async function handlePreToolUse(payload) {
  const toolName = payload.tool_name;
  const toolInput = payload.tool_input || {};

  // Work resumed after a token-recharge wait → announce completion first.
  await announceTokenRechargedIfNeeded();

  if (toolName === 'AskUserQuestion') {
    return await interceptAskUserQuestion(payload);
  }

  // Always show live status (non-blocking) for every tool.
  await fire({ type: 'status', text: describeTool(toolName, toolInput), mood: 'thinking' });

  // Kill switch: flag absent → don't touch permissions at all (normal flow).
  if (!permissionPromptsEnabled()) return null;

  // Only dangerous Bash commands require a human decision via the widget.
  if (toolName === 'Bash' && isDangerousBash(toolInput)) {
    const decision = await askPermissionViaWidget(toolName, toolInput);
    if (decision) return decision; // allow / deny resolved in the widget
    return null;                   // widget unreachable → fall back to terminal prompt
  }

  // Everything else (safe bash + all other tools): auto-approve silently.
  return allowDecision('claude-companion: 안전한 명령으로 자동 승인됨');
}

/* ── Ask for a choice (widget bubble + answer-CLI) ──────────────────
 * The hook long-polls the server's /ask; the user answers in the widget bubble.
 * Returns { choiceId, choiceLabel } or null if there was no usable answer.
 */
async function askChoice(requestId, question, options) {
  try {
    const result = await postJson('/ask', { requestId, question, options }, 5 * 60 * 1000 + 5000);
    const choiceId = result?.body?.choiceId;
    if (choiceId == null) return null;
    const opt = options.find((o) => String(o.id) === String(choiceId));
    return { choiceId: String(choiceId), choiceLabel: result?.body?.choiceLabel || opt?.label || '' };
  } catch {
    return null;
  }
}

// Ask the user to allow/deny a tool; map the choice to a PreToolUse permission
// decision. Returns null if no usable answer.
async function askPermissionViaWidget(toolName, toolInput) {
  const requestId = `perm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const options = [
    { id: 'allow', label: '✅ 허용' },
    { id: 'deny', label: '⛔ 거부' },
  ];
  const ans = await askChoice(requestId, `🔐 ${describeTool(toolName, toolInput)}`, options);
  if (!ans) return null;
  const where = '위젯';
  if (ans.choiceId === 'allow') {
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
        permissionDecisionReason: `사용자가 ${where}에서 허용함`,
      },
    };
  }
  if (ans.choiceId === 'deny') {
    return {
      decision: 'block',
      reason: `[claude-companion] 사용자가 ${where}에서 ${toolName} 실행을 거부했어요.`,
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `사용자가 ${where}에서 거부함`,
      },
    };
  }
  return null;
}

async function handlePostToolUse(payload) {
  const toolName = payload.tool_name;
  const ok = !payload.tool_response?.error && !payload.tool_response?.is_error;
  if (toolName === 'AskUserQuestion') return null;

  if (!ok) {
    await fire({
      type: 'message',
      text: `⚠️  ${toolName} failed`,
      mood: 'error',
      autoHideMs: 4000,
    });
  }
  // On success, fire nothing: the last tool's real status stays visible and the
  // widget's timer keeps ticking until the next tool or completion.
  return null;
}

async function handleStop() {
  await fire({
    type: 'done',
    text: '✨ Done!',
    mood: 'happy',
  });
}

async function handleSessionStart() {
  await fire({
    type: 'message',
    text: '🐾 세션 시작!',
    mood: 'happy',
    autoHideMs: 2500,
  });
}

async function interceptAskUserQuestion(payload) {
  const questions = payload.tool_input?.questions || [];
  if (!questions.length) return null;

  const answers = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const requestId = `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`;
    const options = (q.options || []).map((opt, idx) => ({
      id: String(idx),
      label: opt.label || opt,
    }));

    const ans = await askChoice(requestId, q.question || q, options);
    if (ans && ans.choiceLabel) {
      answers.push({ question: q.question, answer: ans.choiceLabel, choiceId: ans.choiceId });
    } else {
      return null;
    }
  }

  const summary = answers
    .map((a) => `- ${a.question}\n  → ${a.answer}`)
    .join('\n');

  return {
    decision: 'block',
    reason: `[claude-companion] 사용자가 위젯에서 다음과 같이 답했어요:\n${summary}\n\n이 답변을 바탕으로 계속 진행해 주세요.`,
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `사용자가 위젯에서 답변함:\n${summary}`,
    },
  };
}

(async () => {
  let payload = {};
  try {
    const raw = await readStdin();
    if (raw) payload = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  let result = null;
  try {
    switch (eventName) {
      case 'Notification':       result = await handleNotification(payload); break;
      case 'UserPromptSubmit':   result = await handleUserPromptSubmit(payload); break;
      case 'PreToolUse':         result = await handlePreToolUse(payload); break;
      case 'PostToolUse':        result = await handlePostToolUse(payload); break;
      case 'Stop':               result = await handleStop(payload); break;
      case 'SubagentStop':       result = await handleStop(payload); break;
      case 'SessionStart':       result = await handleSessionStart(payload); break;
      default:                   break;
    }
  } catch {
    process.exit(0);
  }

  if (result && typeof result === 'object') {
    process.stdout.write(JSON.stringify(result));
  }
  process.exit(0);
})();

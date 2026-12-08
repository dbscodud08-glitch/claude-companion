import { Character } from './character.js';

const canvas = document.getElementById('character-canvas');
const bubble = document.getElementById('bubble');
const bubbleText = document.getElementById('bubble-text');
const bubbleOptions = document.getElementById('bubble-options');
const characterHit = document.getElementById('character-hit');
const characterWrap = document.getElementById('character-wrap');

const character = new Character(canvas);
character.start();

// DEBUG — log every bubble update so we can see in DevTools console
const _origLog = (...args) => console.log('[companion]', ...args);
window.addEventListener('error', (e) => _origLog('error:', e.message, e.filename, e.lineno));
_origLog('renderer loaded, bubble:', bubble, 'bubbleText:', bubbleText);

let hideTimer = null;
let lastHookActivity = 0;
let bubbleIsIdleQuote = false;
let bubbleIsDone = false; // a completion bubble that stays until clicked
let workActive = false;   // true from first work status until done/hide — suppresses idle quotes
let tokenWaiting = false;     // true while paused waiting for token recharge — keeps the notice up
let tokenDoneHoldUntil = 0;   // brief window so a "충전 완료" toast is seen before work status replaces it
let pendingStatusTimer = null;
let bubbleToken = 0; // bumped on every showBubble() call — lets a delayed follow-up (e.g. a "✓ selected" toast) detect a newer bubble (e.g. the next question in a multi-question AskUserQuestion) already replaced it, and skip clobbering it

/* Session-scoped status timer (Reading…(1m 29s) style)
   - Starts on first status event
   - Keeps ticking across multiple status events (verb changes, timer continues)
   - Cleared on 'done', 'question', or 'hide'
*/
let sessionStartTime = null;
let sessionTimerInterval = null;
let currentStatusText = '';
let currentStatusMood = 'thinking';

/* Detect and mark whether the bubble text is overflowing its 3-line cap */
function updateTruncationState() {
  if (!bubbleText) return;
  if (bubbleText.scrollHeight > bubbleText.clientHeight + 1) {
    bubbleText.classList.add('is-truncated');
  } else {
    bubbleText.classList.remove('is-truncated');
  }
}

/* ── Dynamic window resize ───────────────────────── */
function requestWindowResize(animate = false) {
  const bubbleVisible = !bubble.classList.contains('hidden') && bubble.style.display !== 'none';
  // Use scrollHeight to read the natural content height even when the flex
  // container would otherwise shrink the element.
  const bubbleH = bubbleVisible
    ? Math.max(bubble.scrollHeight, bubble.offsetHeight) + 6
    : 0;
  const bubbleW = bubbleVisible
    ? Math.max(bubble.scrollWidth, bubble.offsetWidth)
    : 0;
  const charH = characterWrap.offsetHeight;
  const charW = characterWrap.offsetWidth;
  // 16 = stage vertical padding (8+8), -8 = bubble overlap into the canvas
  // (must match the .bubble `bottom: calc(100% - 8px)` rule), +8 top breathing.
  const height = bubbleH + charH + 16 - 8 + 8;
  const width = Math.max(bubbleW, charW) + 16;
  window.companion.resize({ width, height, animate });
}

/* ── Helpers ─────────────────────────────────────── */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatElapsed(ms) {
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

/* ── Session timer ───────────────────────────────── */
function setStatus(text, mood) {
  currentStatusText = text || '';
  currentStatusMood = mood || 'thinking';
  if (sessionStartTime == null) sessionStartTime = Date.now();
  if (!sessionTimerInterval) {
    sessionTimerInterval = setInterval(refreshStatusBubble, 1000);
  }
  refreshStatusBubble();
}

function endSession() {
  if (sessionTimerInterval) clearInterval(sessionTimerInterval);
  sessionTimerInterval = null;
  sessionStartTime = null;
  currentStatusText = '';
}

function refreshStatusBubble() {
  if (!sessionStartTime || !currentStatusText) return;
  clearTimeout(hideTimer);
  resetExpand(); // status bubbles never show expanded full-text

  bubble.style.display = 'block';
  // Force reflow so transition plays on first appearance
  // eslint-disable-next-line no-unused-expressions
  bubble.offsetHeight;
  bubble.classList.remove('hidden');
  bubble.classList.add('thinking');

  const elapsed = formatElapsed(Date.now() - sessionStartTime);
  bubbleText.innerHTML =
    `${escapeHtml(currentStatusText)}<br><span class="elapsed">(${elapsed})</span>`;
  bubbleOptions.innerHTML = '';
  bubbleIsIdleQuote = false;
  bubbleIsDone = false;

  if (currentStatusMood) character.setMood(currentStatusMood);
  requestAnimationFrame(() => {
    updateTruncationState();
    requestWindowResize();
  });
}

/* ── Generic bubble (message / question) ─────────── */
function showBubble({ text, options = [], requestId = null, mood = null, autoHideMs = null, thinking = false, isIdle = false, isDone = false }) {
  const myToken = ++bubbleToken;
  clearTimeout(hideTimer);
  resetExpand(); // new content → drop any prior hover-expand state
  bubble.style.display = 'block';
  // eslint-disable-next-line no-unused-expressions
  bubble.offsetHeight;
  bubble.classList.remove('hidden');

  if (thinking) bubble.classList.add('thinking');
  else bubble.classList.remove('thinking');

  bubbleText.textContent = text || '';
  bubbleIsIdleQuote = isIdle;
  bubbleIsDone = isDone;

  bubbleOptions.innerHTML = '';
  options.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.className = 'bubble-option';
    btn.dataset.choiceId = opt.id != null ? String(opt.id) : String(idx);
    btn.innerHTML = `<span class="opt-num">${idx + 1}</span><span class="opt-label" title="${escapeHtml(opt.label)}">${escapeHtml(opt.label)}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.classList.add('selected');
      window.companion.sendAnswer({
        requestId,
        choiceId: btn.dataset.choiceId,
        choiceLabel: opt.label,
      });
      setTimeout(() => {
        // Skip if a newer bubble (e.g. the next question in a multi-question
        // AskUserQuestion) already replaced this one — don't clobber it.
        if (bubbleToken === myToken) showBubble({ text: `✓ ${opt.label}`, autoHideMs: 2000 });
      }, 250);
    });
    bubbleOptions.appendChild(btn);
  });

  if (mood) character.setMood(mood);
  // No talk()/squash overlay — the rigged model's own clips are the only motion.

  if (autoHideMs && options.length === 0) {
    hideTimer = setTimeout(() => hideBubble(), autoHideMs);
  }

  requestAnimationFrame(() => {
    updateTruncationState();
    requestWindowResize();
  });
}

function hideBubble() {
  // Invariant: the bubble is hidden ONLY when no work is in progress. If a work
  // session is still active (status/question seen, not yet done/hide), never go
  // blank — restore the live status bubble instead.
  if (workActive) {
    refreshStatusBubble();
    return;
  }
  bubble.classList.add('hidden');
  bubble.classList.remove('thinking');
  bubbleIsIdleQuote = false;
  bubbleIsDone = false;
  const myToken = bubbleToken;
  setTimeout(() => {
    // Skip if a newer bubble has appeared since (same race as the option
    // click's delayed "✓ selected" toast) — don't blank it out from under it.
    if (bubbleToken !== myToken) return;
    bubble.style.display = 'none';
    bubbleOptions.innerHTML = '';
    bubbleText.textContent = '';
    requestAnimationFrame(requestWindowResize);
  }, 200);
}

/* ── Idle quotes ─────────────────────────────────── */
const IDLE_QUOTES = [
  // 멍 때리기 / 졸림
  '흠..', '심심해..', '뭐 하지?', '💭 ...', 'ZZZ...',
  '(하품)', '잠깐 졸까?', '🌙 ...', '눈 깜빡..', '🪐 멍 때리는 중',
  // 강아지 무드
  '🐾', '🐶 멍!', '🐕 꼬리 살랑살랑', '🦴 골골..', '코끝 킁킁',
  '발바닥 보송보송', '간식 주실 분?', '한 입만..🍪',
  // 일/개발 무드
  '코드 짜고 싶다..', '키보드 따다닥..', '슬슬 시작해볼까?',
  '뭐라도 시켜줘', '도와줄까?', '오늘 수고했어',
  // 평온 / 분위기
  '🎵 ♪~', '🎶 흥얼흥얼', '🍵 차 한 잔..', '☕️ 커피 한 잔?',
  '☀️ 햇살 좋다', '🌸 살랑살랑', '🌿 평화롭다',
  // 작은 동작 / 관찰
  '👀 두리번두리번', '쉿..', '...', '아무 일도 안 일어나..',
];

function isWidgetBusy() {
  if (workActive) return true;           // a work session is in progress
  if (tokenWaiting) return true;         // showing the token-recharge notice
  if (bubbleOptions.children.length > 0) return true;
  if (sessionTimerInterval) return true; // status timer running
  if (bubble.classList.contains('thinking')) return true;
  if (!bubble.classList.contains('hidden') && bubble.style.display !== 'none' && !bubbleIsIdleQuote) return true;
  if (Date.now() - lastHookActivity < 5000) return true;
  return false;
}

function scheduleNextIdleQuote() {
  const delay = 5 * 60 * 1000; // 5 minutes between idle quotes
  setTimeout(() => {
    if (!isWidgetBusy()) {
      const quote = IDLE_QUOTES[Math.floor(Math.random() * IDLE_QUOTES.length)];
      showBubble({
        text: quote,
        autoHideMs: 2500 + Math.random() * 2000,
        mood: 'happy',
        isIdle: true,
      });
    }
    scheduleNextIdleQuote();
  }, delay);
}

/* ── Click handlers ─────────────────────────────── */
bubble.addEventListener('click', (e) => {
  if (e.target.closest('.bubble-option')) return;
  if (bubbleOptions.children.length > 0) return;
  // Clicking any non-option bubble (including the persistent completion bubble)
  // opens the terminal silently and dismisses the bubble — no toast.
  window.companion.openTerminal();
  if (bubbleIsDone) character.setActivity('idle');
  hideBubble();
});

// Reveal full text on hover — ONLY for selection bubbles (options present), and
// ONLY after dwelling for 3s. Plain work-status bubbles never expand.
let hoverExpandTimer = null;
function resetExpand() {
  clearTimeout(hoverExpandTimer);
  hoverExpandTimer = null;
  bubble.classList.remove('expanded');
}
function collapseBubble() {
  const wasExpanded = bubble.classList.contains('expanded');
  resetExpand();
  if (wasExpanded) requestAnimationFrame(() => requestWindowResize(true)); // shrink back, animated
}
bubble.addEventListener('mouseenter', () => {
  if (bubbleOptions.children.length === 0) return; // not a selection bubble → ignore
  clearTimeout(hoverExpandTimer);
  hoverExpandTimer = setTimeout(() => {
    bubble.classList.add('expanded');
    requestAnimationFrame(() => requestWindowResize(true)); // grow to fit, animated
  }, 2000);
});
bubble.addEventListener('mouseleave', collapseBubble);

characterHit.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.companion.showContextMenu();
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.companion.showContextMenu();
});

/* ── Hook events ─────────────────────────────────── */
window.companion.onEvent((event) => {
  if (event.type !== 'hide') lastHookActivity = Date.now();

  switch (event.type) {
    case 'status': {
      // Update verb + keep timer running
      workActive = true;
      character.setActivity('working');
      // If a "토큰 충전 완료" toast is still on screen, let it breathe before the
      // work status replaces it.
      const hold = tokenDoneHoldUntil - Date.now();
      if (hold > 0) {
        const text = event.text, mood = event.mood;
        clearTimeout(pendingStatusTimer);
        pendingStatusTimer = setTimeout(() => setStatus(text, mood), hold + 50);
      } else {
        setStatus(event.text, event.mood);
      }
      break;
    }

    case 'token-wait':
      // Paused: no tokens left, waiting for recharge. Keep a persistent notice up
      // (no elapsed timer — Claude isn't working), and suppress idle quotes.
      tokenWaiting = true;
      character.setActivity('idle');
      endSession();
      showBubble({ text: event.text || '🔋 토큰 충전 중…', mood: 'thinking', autoHideMs: null });
      break;

    case 'token-done':
      // Recharge finished. Show a brief celebratory toast; the hold window lets it
      // stay visible even if a work status arrives right after.
      tokenWaiting = false;
      character.setActivity('idle');
      tokenDoneHoldUntil = Date.now() + 2500;
      showBubble({ text: event.text || '✅ 토큰 충전 완료!', mood: 'happy', autoHideMs: null });
      break;

    case 'activity':
      // Manual trigger (tray test menu). 'jump' is a one-shot; others are states.
      if (event.name === 'jump') character.jump();
      else character.setActivity(event.name);
      break;

    case 'pose':
      // Debug/tuning: adjust camera framing & model facing live over IPC.
      character.setPose({ yawDeg: event.yawDeg, pitchDeg: event.pitchDeg, zoom: event.zoom });
      break;

    case 'message':
      // Ephemeral toast — doesn't end the session, just interrupts the status
      // bubble briefly. When its autoHide fires, hideBubble() restores the live
      // status automatically while work is active (workActive), so no gap.
      showBubble({
        text: event.text,
        mood: event.mood,
        autoHideMs: event.autoHideMs || Math.min(5000, (event.text?.length || 0) * 80 + 2500),
      });
      break;

    case 'question':
      workActive = true;
      endSession();
      character.setActivity('waiting');
      showBubble({
        text: event.question,
        options: event.options,
        requestId: event.requestId,
        mood: 'thinking',
        autoHideMs: null,
      });
      character.bounce();
      break;

    case 'done':
      // Completion bubble stays up until the user clicks it to dismiss.
      workActive = false;
      tokenWaiting = false;
      character.setActivity('done'); // plays the done.glb clip only — no extra procedural effects layered on top
      endSession();
      showBubble({
        text: event.text || '✨ Done!',
        mood: event.mood || 'happy',
        autoHideMs: null,
        isDone: true,
      });
      break;

    case 'hide':
      workActive = false;
      tokenWaiting = false;
      character.setActivity('idle');
      endSession();
      hideBubble();
      break;

    default:
      break;
  }
});

/* ── Boot ────────────────────────────────────────── */
bubble.style.display = 'none';

setTimeout(() => {
  showBubble({
    text: '안녕! 준비됐어 🐾',
    autoHideMs: 3500,
    mood: 'happy',
  });
}, 400);

scheduleNextIdleQuote();

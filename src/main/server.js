const express = require('express');
const config = require('./config');

/**
 * Local HTTP server that Claude Code hooks talk to.
 *
 * Routes:
 *   POST /event       — fire-and-forget event (progress text, status, etc.)
 *   POST /ask         — synchronous question (long-poll until user answers in widget)
 *   POST /answer      — internal callback (renderer sends user's choice back; not used by hooks)
 *   GET  /healthz     — health check
 */
function startServer({ port, onEvent }) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // requestId -> { resolve, timeout }
  const pending = new Map();

  app.get('/healthz', (req, res) => {
    res.json({ ok: true, pid: process.pid });
  });

  app.post('/event', (req, res) => {
    const event = req.body || {};
    onEvent(event);
    res.json({ ok: true });
  });

  app.post('/ask', (req, res) => {
    const { requestId, question, options } = req.body || {};
    if (!requestId || !question || !Array.isArray(options)) {
      res.status(400).json({ error: 'requestId, question, options[] required' });
      return;
    }

    // Forward to renderer
    onEvent({
      type: 'question',
      requestId,
      question,
      options,
    });

    // Wait for /answer (or timeout)
    const timeout = setTimeout(() => {
      if (pending.has(requestId)) {
        pending.delete(requestId);
        res.status(504).json({ error: 'timeout', requestId });
      }
    }, config.ANSWER_TIMEOUT_MS);

    pending.set(requestId, {
      resolve: (payload) => {
        clearTimeout(timeout);
        pending.delete(requestId);
        res.json({ ok: true, ...payload });
      },
    });
  });

  // Hooks can also POST here as a fallback if the widget is not reachable.
  app.post('/answer', (req, res) => {
    const { requestId, choiceId, choiceLabel } = req.body || {};
    const entry = pending.get(requestId);
    if (entry) {
      entry.resolve({ requestId, choiceId, choiceLabel });
      res.json({ ok: true });
    } else {
      res.status(404).json({ error: 'no pending request', requestId });
    }
  });

  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`[companion-server] listening on http://127.0.0.1:${port}`);
  });

  server.on('error', (err) => {
    console.error('[companion-server] error', err.message);
  });

  return {
    server,
    resolveAnswer: (payload) => {
      const entry = pending.get(payload.requestId);
      if (entry) {
        entry.resolve(payload);
      }
    },
  };
}

module.exports = startServer;

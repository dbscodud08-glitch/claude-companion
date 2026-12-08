const path = require('path');
const os = require('os');

module.exports = {
  PORT: 47474,
  CHARACTER_WIDTH: 128,
  CHARACTER_HEIGHT: 160,
  BUBBLE_WIDTH: 130,
  BUBBLE_HEIGHT_MAX: 200,
  WINDOW_PADDING_BOTTOM: 16,
  WINDOW_PADDING_RIGHT: 16,
  ANSWER_TIMEOUT_MS: 5 * 60 * 1000,
  STATE_DIR: path.join(os.homedir(), '.claude-companion'),

  // Per-user character overrides so anyone can use the widget by dropping in
  // their own model — no code edits. Optional files in STATE_DIR:
  //   character.glb         — used instead of the bundled model if present
  //   character.config.json — { yawDeg, pitchDeg, zoom } facing/framing tweaks
  MODEL_OVERRIDE: path.join(os.homedir(), '.claude-companion', 'character.glb'),
  CHARACTER_CONFIG: path.join(os.homedir(), '.claude-companion', 'character.config.json'),
  // Defaults tuned for the bundled model; a new model usually just needs yawDeg.
  CHARACTER_DEFAULT_POSE: { yawDeg: -5, pitchDeg: 12, zoom: 0.7 },
};

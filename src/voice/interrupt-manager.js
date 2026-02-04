/**
 * Manages barge-in / interruption when user starts speaking while TTS is playing.
 *
 * Two modes:
 *   - "polite" (default): Stop TTS playback + clear audio queue.
 *     Claude keeps generating visually. User's new input queued until Claude finishes.
 *   - "aggressive": Stop TTS + send Escape to PTY to cancel Claude's generation.
 *     Wait 200ms for PTY to settle, then write user's transcribed text.
 */
class InterruptManager {
  /**
   * @param {object} options
   * @param {string} options.mode - 'polite' or 'aggressive'
   * @param {function} options.onStopAudio - callback to stop TTS audio playback
   * @param {function} options.onFlushAudio - callback to clear audio queue
   * @param {function} options.onPtyWrite - callback(data) to write to PTY
   * @param {function} options.onResetBuffer - callback to reset sentence buffer
   * @param {function} options.onStateChange - callback(state) to update voice state
   */
  constructor(options = {}) {
    this.mode = options.mode || 'polite';
    this._onStopAudio = options.onStopAudio || (() => {});
    this._onFlushAudio = options.onFlushAudio || (() => {});
    this._onPtyWrite = options.onPtyWrite || (() => {});
    this._onResetBuffer = options.onResetBuffer || (() => {});
    this._onStateChange = options.onStateChange || (() => {});
    this._pendingInput = null;
    this._settleTimer = null;
  }

  /**
   * Set the interrupt mode.
   * @param {'polite'|'aggressive'} mode
   */
  setMode(mode) {
    if (mode === 'polite' || mode === 'aggressive') {
      this.mode = mode;
    }
  }

  /**
   * Trigger an interrupt. Called when user starts speaking while TTS is playing.
   * @param {string} [pendingTranscript] - Optional text the user is currently saying
   */
  interrupt(pendingTranscript) {
    // Always: stop audio immediately
    this._onStopAudio();
    this._onFlushAudio();
    this._onResetBuffer();

    if (this.mode === 'aggressive') {
      // Send Escape to PTY to cancel Claude's generation
      this._onPtyWrite('\x1b');

      if (pendingTranscript) {
        this._pendingInput = pendingTranscript;
        // Wait for PTY to settle before sending new input
        this._settleTimer = setTimeout(() => {
          if (this._pendingInput) {
            this._onPtyWrite(this._pendingInput + '\r');
            this._pendingInput = null;
          }
        }, 200);
      }
    }

    // Transition to listening state
    this._onStateChange('listening');
  }

  /**
   * If there's pending input from an aggressive interrupt, write it now.
   * Called when the PTY is ready for new input.
   * @param {string} text
   */
  writePendingOrNew(text) {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
    this._pendingInput = null;
    this._onPtyWrite(text + '\r');
  }

  /**
   * Clean up timers.
   */
  destroy() {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
    this._pendingInput = null;
  }
}

module.exports = InterruptManager;

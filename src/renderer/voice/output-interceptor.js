/**
 * Taps into terminal data stream, strips ANSI codes, and feeds the Claude output parser.
 * Acts as middleware between the terminal data flow and the voice pipeline.
 */
class OutputInterceptor {
  /**
   * @param {AnsiStripper} ansiStripper - ANSI code stripper
   * @param {ClaudeOutputParser} parser - Claude output parser
   */
  constructor(ansiStripper, parser) {
    this._stripper = ansiStripper;
    this._parser = parser;
    this._active = false;
    this._flushTimer = null;
    this._flushDelay = 2000; // Flush parser after 2s of no output (response likely done)
  }

  /**
   * Start intercepting terminal output.
   */
  start() {
    this._active = true;
  }

  /**
   * Stop intercepting terminal output.
   */
  stop() {
    this._active = false;
    this._clearFlushTimer();
    this._parser.reset();
  }

  /**
   * Feed raw terminal data to the interceptor.
   * Called from the terminal's onData listener.
   * @param {string} rawData - Raw terminal output (with ANSI codes)
   */
  feed(rawData) {
    if (!this._active) return;

    // Strip ANSI escape codes
    const clean = this._stripper.strip(rawData);

    if (clean.length === 0) return;

    // Feed to parser
    this._parser.feed(clean);

    // Reset the flush timer - if no more data comes, flush after delay
    this._resetFlushTimer();
  }

  /**
   * Reset the timer that flushes the parser when output stops.
   */
  _resetFlushTimer() {
    this._clearFlushTimer();
    this._flushTimer = setTimeout(() => {
      if (this._active) {
        this._parser.flush();
      }
    }, this._flushDelay);
  }

  _clearFlushTimer() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
  }

  /**
   * Force flush the parser now.
   */
  flush() {
    this._clearFlushTimer();
    this._parser.flush();
  }

  /**
   * Reset the interceptor and parser state.
   */
  reset() {
    this._clearFlushTimer();
    this._parser.reset();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = OutputInterceptor;
}

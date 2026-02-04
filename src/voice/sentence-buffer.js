/**
 * Accumulates streaming text into sentence-sized chunks for natural TTS.
 *
 * - Splits on sentence boundaries: .!? followed by space + capital letter
 * - Splits on double newlines as secondary boundary
 * - 800ms flush timeout if text pauses mid-sentence
 * - 20-char minimum chunk size to avoid choppy single-word TTS
 * - reset() on interrupt to clear pending text
 */
class SentenceBuffer {
  constructor(options = {}) {
    this.minChunkSize = options.minChunkSize || 20;
    this.flushTimeoutMs = options.flushTimeoutMs || 800;
    this.onSentence = options.onSentence || null; // callback(text)

    this._buffer = '';
    this._flushTimer = null;
  }

  /**
   * Add text to the buffer. Complete sentences are emitted immediately.
   * @param {string} text
   */
  add(text) {
    this._clearFlushTimer();
    this._buffer += text;
    this._tryEmit();
    this._startFlushTimer();
  }

  /**
   * Try to emit complete sentences from the buffer.
   */
  _tryEmit() {
    // Sentence boundary: .!? followed by whitespace and uppercase or end of buffer section
    // Also split on double newlines
    const sentencePattern = /([.!?])\s+(?=[A-Z"\u2018\u201C([])/;
    const doubleNewline = /\n\n+/;

    let emitted = true;
    while (emitted) {
      emitted = false;

      // Check for double newline split
      const nlMatch = this._buffer.match(doubleNewline);
      if (nlMatch && nlMatch.index !== undefined) {
        const before = this._buffer.slice(0, nlMatch.index).trim();
        this._buffer = this._buffer.slice(nlMatch.index + nlMatch[0].length);
        if (before.length >= this.minChunkSize) {
          this._emit(before);
          emitted = true;
          continue;
        } else if (before.length > 0) {
          // Too short, prepend back
          this._buffer = before + ' ' + this._buffer;
        }
      }

      // Check for sentence boundary
      const match = this._buffer.match(sentencePattern);
      if (match && match.index !== undefined) {
        const endIdx = match.index + 1; // Include the punctuation
        const sentence = this._buffer.slice(0, endIdx).trim();
        this._buffer = this._buffer.slice(endIdx).trimStart();

        if (sentence.length >= this.minChunkSize) {
          this._emit(sentence);
          emitted = true;
        } else if (sentence.length > 0) {
          // Too short on its own, prepend to next
          this._buffer = sentence + ' ' + this._buffer;
          emitted = false;
        }
      }
    }
  }

  /**
   * Emit a sentence chunk.
   * @param {string} text
   */
  _emit(text) {
    if (this.onSentence && text.length > 0) {
      this.onSentence(text);
    }
  }

  /**
   * Start the flush timer. If no new text arrives within the timeout,
   * flush whatever is in the buffer.
   */
  _startFlushTimer() {
    if (this._buffer.trim().length > 0) {
      this._flushTimer = setTimeout(() => {
        this.flush();
      }, this.flushTimeoutMs);
    }
  }

  /**
   * Clear the pending flush timer.
   */
  _clearFlushTimer() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
  }

  /**
   * Force-emit whatever is in the buffer.
   */
  flush() {
    this._clearFlushTimer();
    const text = this._buffer.trim();
    this._buffer = '';
    if (text.length > 0) {
      this._emit(text);
    }
  }

  /**
   * Clear the buffer without emitting. Used on interrupt.
   */
  reset() {
    this._clearFlushTimer();
    this._buffer = '';
  }
}

module.exports = SentenceBuffer;

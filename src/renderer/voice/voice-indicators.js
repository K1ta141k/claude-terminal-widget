/**
 * UI state management for voice indicators.
 * Manages the mic button, state indicator strip, and transcript overlay.
 */
class VoiceIndicators {
  constructor() {
    this._micButton = null;
    this._stateStrip = null;
    this._transcriptOverlay = null;
    this._transcriptTimer = null;
    this._enabled = false;
    this._state = 'idle';
  }

  /**
   * Initialize indicators by finding DOM elements.
   */
  init() {
    this._micButton = document.getElementById('btn-voice');
    this._stateStrip = document.getElementById('voice-state-strip');
    this._transcriptOverlay = document.getElementById('voice-transcript');
    this.updateUI();
  }

  /**
   * Set whether voice is enabled.
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this._enabled = enabled;
    this.updateUI();
  }

  /**
   * Set the current voice state.
   * @param {string} state - 'idle', 'listening', 'processing', 'speaking'
   */
  setState(state) {
    this._state = state;
    this.updateUI();
  }

  /**
   * Show a transcript in the overlay.
   * @param {string} text
   * @param {boolean} isFinal
   */
  showTranscript(text, isFinal) {
    if (!this._transcriptOverlay) return;

    this._transcriptOverlay.textContent = isFinal ? text : `${text}...`;
    this._transcriptOverlay.classList.add('visible');

    // Clear previous fade timer
    if (this._transcriptTimer) {
      clearTimeout(this._transcriptTimer);
    }

    // Fade out after 3 seconds for final transcripts
    if (isFinal) {
      this._transcriptTimer = setTimeout(() => {
        this._transcriptOverlay.classList.remove('visible');
      }, 3000);
    }
  }

  /**
   * Hide the transcript overlay immediately.
   */
  hideTranscript() {
    if (this._transcriptOverlay) {
      this._transcriptOverlay.classList.remove('visible');
    }
    if (this._transcriptTimer) {
      clearTimeout(this._transcriptTimer);
      this._transcriptTimer = null;
    }
  }

  /**
   * Update all UI elements based on current state.
   */
  updateUI() {
    this._updateMicButton();
    this._updateStateStrip();
  }

  _updateMicButton() {
    if (!this._micButton) return;

    // Remove all state classes
    this._micButton.classList.remove('voice-off', 'voice-idle', 'voice-listening', 'voice-processing', 'voice-speaking');

    if (!this._enabled) {
      this._micButton.classList.add('voice-off');
      this._micButton.title = 'Enable voice (Ctrl+Shift+V)';
    } else {
      switch (this._state) {
        case 'idle':
          this._micButton.classList.add('voice-idle');
          this._micButton.title = 'Voice active - idle (Ctrl+Shift+V)';
          break;
        case 'listening':
          this._micButton.classList.add('voice-listening');
          this._micButton.title = 'Listening... (Ctrl+Shift+V)';
          break;
        case 'processing':
          this._micButton.classList.add('voice-processing');
          this._micButton.title = 'Processing... (Ctrl+Shift+V)';
          break;
        case 'speaking':
          this._micButton.classList.add('voice-speaking');
          this._micButton.title = 'Speaking... (Ctrl+Shift+V)';
          break;
      }
    }
  }

  _updateStateStrip() {
    if (!this._stateStrip) return;

    // Remove all state classes
    this._stateStrip.classList.remove('hidden', 'state-idle', 'state-listening', 'state-processing', 'state-speaking');

    if (!this._enabled) {
      this._stateStrip.classList.add('hidden');
    } else {
      switch (this._state) {
        case 'idle':
          this._stateStrip.classList.add('state-idle');
          break;
        case 'listening':
          this._stateStrip.classList.add('state-listening');
          break;
        case 'processing':
          this._stateStrip.classList.add('state-processing');
          break;
        case 'speaking':
          this._stateStrip.classList.add('state-speaking');
          break;
      }
    }
  }

  /**
   * Clean up timers.
   */
  destroy() {
    if (this._transcriptTimer) {
      clearTimeout(this._transcriptTimer);
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = VoiceIndicators;
}

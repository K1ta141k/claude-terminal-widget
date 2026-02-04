/**
 * Renderer-side orchestrator for voice conversation.
 * Coordinates mic capture, audio playback, output interception, and UI indicators.
 * Communicates with the main process VoiceService via IPC.
 */
class VoiceController {
  /**
   * @param {object} electronAPI - The exposed electronAPI from preload
   * @param {Terminal} terminal - xterm.js terminal instance
   */
  constructor(electronAPI, terminal) {
    this._api = electronAPI;
    this._terminal = terminal;
    this._enabled = false;
    this._state = 'idle';

    // Sub-components (initialized lazily)
    this._micCapture = null;
    this._audioPlayback = null;
    this._outputInterceptor = null;
    this._indicators = null;
    this._ansiStripper = null;
    this._parser = null;
  }

  /**
   * Initialize the voice controller and set up IPC listeners.
   */
  init() {
    // Initialize UI indicators
    this._indicators = new VoiceIndicators();
    this._indicators.init();

    // Initialize ANSI stripper and parser
    this._ansiStripper = AnsiStripper;
    this._parser = new ClaudeOutputParser();

    // Parser emits speakable text -> send to main process for TTS
    this._parser.onSpeakable = (text) => {
      if (this._enabled && this._api.voice) {
        this._api.voice.sendTtsText(text, false);
      }
    };

    // Initialize output interceptor
    this._outputInterceptor = new OutputInterceptor(this._ansiStripper, this._parser);

    // Initialize audio playback
    this._audioPlayback = new AudioPlayback({ sampleRate: 24000 });
    this._audioPlayback.onPlaybackEnded = () => {
      // When all audio finishes playing, notify main process
    };
    this._audioPlayback.onQueueEmpty = () => {
      // Audio queue drained
    };

    // Set up IPC listeners from main process
    this._setupIpcListeners();

    // Set up mic button click handler
    const micButton = document.getElementById('btn-voice');
    if (micButton) {
      micButton.addEventListener('click', () => {
        this.toggle();
      });
    }
  }

  /**
   * Set up listeners for IPC messages from the main process.
   */
  _setupIpcListeners() {
    const voice = this._api.voice;
    if (!voice) return;

    // Voice state changes
    voice.onState((data) => {
      this._state = data.state;
      this._enabled = data.enabled;
      this._indicators.setEnabled(data.enabled);
      this._indicators.setState(data.state);

      // Gate mic during TTS playback
      if (data.state === 'speaking') {
        // STT is paused on main process side
      }
    });

    // STT transcript results
    voice.onTranscript((data) => {
      this._indicators.showTranscript(data.text, data.isFinal);
    });

    // TTS audio chunks for playback
    voice.onAudioPlayback((audioData) => {
      if (this._audioPlayback) {
        this._audioPlayback.enqueue(audioData);
      }
    });

    // Flush audio queue (interrupt)
    voice.onAudioFlush(() => {
      if (this._audioPlayback) {
        this._audioPlayback.flush();
      }
      this._indicators.hideTranscript();
    });

    // Voice errors
    voice.onError((data) => {
      console.error('Voice error:', data.message);
      // Could show a toast or notification here
    });
  }

  /**
   * Toggle voice on/off.
   */
  async toggle() {
    if (this._enabled) {
      await this.disable();
    } else {
      await this.enable();
    }
  }

  /**
   * Enable voice mode.
   */
  async enable() {
    try {
      // Initialize audio playback (needs user gesture)
      this._audioPlayback.init();

      // Start mic capture
      this._micCapture = new MicCapture();
      this._micCapture.onAudioChunk = (audioBuffer) => {
        if (this._api.voice) {
          this._api.voice.sendAudioChunk(audioBuffer);
        }
      };
      await this._micCapture.start();

      // Start output interception
      this._outputInterceptor.start();

      // Tell main process to enable voice
      if (this._api.voice) {
        this._api.voice.toggle(true);
      }

      this._enabled = true;
    } catch (err) {
      console.error('Failed to enable voice:', err);
      this.disable();
    }
  }

  /**
   * Disable voice mode.
   */
  async disable() {
    // Stop mic
    if (this._micCapture) {
      this._micCapture.stop();
      this._micCapture = null;
    }

    // Stop audio
    if (this._audioPlayback) {
      this._audioPlayback.flush();
    }

    // Stop interception
    if (this._outputInterceptor) {
      this._outputInterceptor.stop();
    }

    // Tell main process
    if (this._api.voice) {
      this._api.voice.toggle(false);
    }

    this._enabled = false;
    this._indicators.setEnabled(false);
    this._indicators.setState('idle');
    this._indicators.hideTranscript();
  }

  /**
   * Feed terminal data to the output interceptor.
   * Called from the terminal onData hook.
   * @param {string} data - Raw terminal output
   */
  feedTerminalData(data) {
    if (this._outputInterceptor && this._enabled) {
      this._outputInterceptor.feed(data);
    }
  }

  /**
   * Handle interrupt (user started speaking during TTS).
   */
  interrupt() {
    if (this._audioPlayback) {
      this._audioPlayback.flush();
    }
    if (this._api.voice) {
      this._api.voice.interrupt();
    }
  }

  /**
   * Clean up resources.
   */
  destroy() {
    this.disable();
    if (this._audioPlayback) {
      this._audioPlayback.destroy();
    }
    if (this._indicators) {
      this._indicators.destroy();
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = VoiceController;
}

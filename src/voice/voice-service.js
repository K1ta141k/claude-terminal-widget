const { ipcMain } = require('electron');
const VoiceConfig = require('./voice-config');
const SentenceBuffer = require('./sentence-buffer');
const InterruptManager = require('./interrupt-manager');
const DeepgramSTT = require('./providers/deepgram-stt');
const CartesiaTTS = require('./providers/cartesia-tts');

/**
 * Main process orchestrator for voice conversation.
 * Manages STT/TTS providers, state machine, IPC, and PTY interaction.
 *
 * State machine: idle -> listening -> processing -> speaking -> idle
 *                                                  -> listening (interrupt)
 */
class VoiceService {
  /**
   * @param {BrowserWindow} window - The main Electron window
   * @param {object} ptyProcess - The node-pty process
   */
  constructor(window, ptyProcess) {
    this._window = window;
    this._ptyProcess = ptyProcess;
    this._config = new VoiceConfig();
    this._state = 'idle'; // idle, listening, processing, speaking
    this._enabled = false;
    this._stt = null;
    this._tts = null;
    this._sentenceBuffer = null;
    this._interruptManager = null;
    this._finalTranscript = '';

    // Valid state transitions
    this._validTransitions = {
      idle: ['listening'],
      listening: ['processing', 'idle'],
      processing: ['speaking', 'listening', 'idle'],
      speaking: ['listening', 'idle'],
    };

    this._config.load();
    this._setupSentenceBuffer();
    this._setupInterruptManager();
  }

  /**
   * Register all voice IPC handlers.
   */
  registerIpcHandlers() {
    ipcMain.on('voice:toggle', (_event, { enabled }) => {
      if (enabled) {
        this.enable();
      } else {
        this.disable();
      }
    });

    ipcMain.on('voice:audio-chunk', (_event, audioData) => {
      if (this._stt && this._enabled) {
        this._stt.sendAudio(Buffer.from(audioData));
      }
    });

    ipcMain.on('voice:tts-text', (_event, { text, isFinal }) => {
      if (this._enabled && this._state !== 'idle') {
        this._sentenceBuffer.add(text);
        if (isFinal) {
          this._sentenceBuffer.flush();
        }
      }
    });

    ipcMain.on('voice:interrupt', () => {
      if (this._interruptManager && this._state === 'speaking') {
        this._interruptManager.interrupt();
      }
    });

    ipcMain.on('voice:config-update', (_event, updates) => {
      this._config.update(updates);
      if (updates.interruptMode && this._interruptManager) {
        this._interruptManager.setMode(updates.interruptMode);
      }
    });

    ipcMain.handle('voice:get-config', () => {
      return this._config.getPublicConfig();
    });
  }

  _setupSentenceBuffer() {
    this._sentenceBuffer = new SentenceBuffer({
      onSentence: (text) => {
        this._speakSentence(text);
      },
    });
  }

  _setupInterruptManager() {
    this._interruptManager = new InterruptManager({
      mode: this._config.get('interruptMode'),
      onStopAudio: () => {
        if (this._tts) {
          this._tts.cancel();
        }
        this._sendToRenderer('voice:audio-flush');
      },
      onFlushAudio: () => {
        // Renderer handles clearing its audio queue
      },
      onPtyWrite: (data) => {
        if (this._ptyProcess) {
          this._ptyProcess.write(data);
        }
      },
      onResetBuffer: () => {
        this._sentenceBuffer.reset();
      },
      onStateChange: (state) => {
        this._setState(state);
      },
    });
  }

  /**
   * Enable voice mode: connect to STT and TTS providers.
   */
  async enable() {
    const readiness = this._config.checkReady();
    if (!readiness.ready) {
      this._sendError(`Missing API keys: ${readiness.missing.join(', ')}. Set them as environment variables.`);
      return;
    }

    try {
      // Connect STT
      this._stt = new DeepgramSTT({
        apiKey: this._config.get('deepgramApiKey'),
      });

      this._stt.onTranscript = ({ text, isFinal }) => {
        // Send transcript to renderer for display
        this._sendToRenderer('voice:transcript', { text, isFinal });

        if (isFinal && text) {
          // Accumulate final segments — Deepgram sends multiple finals per utterance
          this._finalTranscript += (this._finalTranscript ? ' ' : '') + text;
        }
      };

      this._stt.onSpeechStarted = () => {
        if (this._state === 'speaking') {
          // Barge-in: user started speaking while TTS is playing
          this._interruptManager.interrupt();
        } else if (this._state === 'idle') {
          this._setState('listening');
        }
      };

      this._stt.onUtteranceEnd = () => {
        if (this._state === 'listening' && this._finalTranscript) {
          this._setState('processing');
          // Write the final transcript to PTY as terminal input
          if (this._ptyProcess) {
            this._ptyProcess.write(this._finalTranscript + '\r');
          }
          this._finalTranscript = '';
        }
      };

      this._stt.onError = (err) => {
        this._sendError(`STT error: ${err.message}`);
      };

      await this._stt.connect();

      // Connect TTS
      this._tts = new CartesiaTTS({
        apiKey: this._config.get('cartesiaApiKey'),
        voiceId: this._config.get('cartesiaVoiceId'),
        sampleRate: this._config.get('ttsSampleRate'),
      });

      this._tts.onAudioChunk = (audioBuffer) => {
        if (this._state === 'speaking' || this._state === 'processing') {
          this._setState('speaking');
          // Send audio to renderer for playback
          this._sendToRenderer('voice:audio-playback', audioBuffer);
        }
      };

      this._tts.onDone = () => {
        if (this._state === 'speaking') {
          // TTS finished, go back to listening
          this._tts.resetContext();
          this._setState('idle');
          // Resume STT mic
          if (this._stt) {
            this._stt.resume();
          }
        }
      };

      this._tts.onError = (err) => {
        this._sendError(`TTS error: ${err.message}`);
      };

      await this._tts.connect();

      this._enabled = true;
      this._setState('idle');
      this._sendToRenderer('voice:state', { state: 'idle', enabled: true });
    } catch (err) {
      this._sendError(`Failed to enable voice: ${err.message}`);
      this.disable();
    }
  }

  /**
   * Disable voice mode: disconnect providers.
   */
  disable() {
    this._enabled = false;

    if (this._stt) {
      this._stt.disconnect();
      this._stt = null;
    }

    if (this._tts) {
      this._tts.cancel();
      this._tts.disconnect();
      this._tts = null;
    }

    this._sentenceBuffer.reset();
    this._finalTranscript = '';
    this._setState('idle');
    this._sendToRenderer('voice:state', { state: 'idle', enabled: false });
  }

  /**
   * Update the PTY reference (e.g., after respawn).
   * @param {object} ptyProcess
   */
  setPtyProcess(ptyProcess) {
    this._ptyProcess = ptyProcess;
  }

  /**
   * Send a sentence to the TTS provider.
   * @param {string} text
   */
  async _speakSentence(text) {
    if (!this._tts || !this._enabled) return;

    // Pause STT while speaking to prevent echo
    if (this._stt) {
      this._stt.pause();
    }

    this._setState('speaking');

    try {
      await this._tts.speak(text);
    } catch (err) {
      this._sendError(`TTS speak error: ${err.message}`);
    }
  }

  /**
   * Set the voice state with transition validation.
   * @param {string} newState
   */
  _setState(newState) {
    const allowed = this._validTransitions[this._state];
    if (!allowed || !allowed.includes(newState)) {
      // Allow any transition to 'idle' as a reset
      if (newState !== 'idle') {
        return;
      }
    }

    this._state = newState;
    this._sendToRenderer('voice:state', { state: newState, enabled: this._enabled });
  }

  /**
   * Send an IPC message to the renderer.
   */
  _sendToRenderer(channel, data) {
    if (this._window && !this._window.isDestroyed()) {
      if (data !== undefined) {
        this._window.webContents.send(channel, data);
      } else {
        this._window.webContents.send(channel);
      }
    }
  }

  /**
   * Send an error to the renderer.
   */
  _sendError(message, code) {
    this._sendToRenderer('voice:error', { message, code });
  }

  /**
   * Clean up on shutdown.
   */
  destroy() {
    this.disable();
    if (this._interruptManager) {
      this._interruptManager.destroy();
    }
  }
}

module.exports = VoiceService;

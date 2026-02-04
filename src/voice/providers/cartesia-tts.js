const WebSocket = require('ws');
const TTSProvider = require('./tts-provider');

/**
 * Cartesia Sonic WebSocket streaming TTS provider.
 *
 * Uses Cartesia's WebSocket API for low-latency streaming TTS.
 * Sends text, receives raw PCM audio chunks for playback.
 */
class CartesiaTTS extends TTSProvider {
  constructor(config = {}) {
    super(config);
    this._ws = null;
    this._cancelled = false;
    this._contextId = null;
    this._sampleRate = config.sampleRate || 24000;
    // Default voice - a natural conversational voice
    this._voiceId = config.voiceId || 'a0e99841-438c-4a64-b679-ae501e7d6091'; // Barbershop Man
    this._modelId = config.modelId || 'sonic';
  }

  async connect() {
    const apiKey = this.config.apiKey;
    if (!apiKey) {
      throw new Error('Cartesia API key is required');
    }

    const url = `wss://api.cartesia.ai/tts/websocket?api_key=${apiKey}&cartesia_version=2024-06-10`;

    return new Promise((resolve, reject) => {
      this._ws = new WebSocket(url);

      this._ws.on('open', () => {
        this.connected = true;
        resolve();
      });

      this._ws.on('message', (data) => {
        this._handleMessage(data);
      });

      this._ws.on('error', (err) => {
        if (!this.connected) {
          reject(err);
        }
        if (this.onError) {
          this.onError(err);
        }
      });

      this._ws.on('close', () => {
        this.connected = false;
      });
    });
  }

  _handleMessage(rawData) {
    if (this._cancelled) return;

    try {
      const msg = JSON.parse(rawData.toString());

      if (msg.type === 'chunk') {
        // Audio data is base64-encoded raw PCM
        if (msg.data) {
          const audioBuffer = Buffer.from(msg.data, 'base64');
          if (this.onAudioChunk) {
            this.onAudioChunk(audioBuffer);
          }
        }
      } else if (msg.type === 'done') {
        if (this.onDone) {
          this.onDone();
        }
      } else if (msg.type === 'error') {
        if (this.onError) {
          this.onError(new Error(msg.message || 'Cartesia TTS error'));
        }
      }
    } catch (err) {
      if (this.onError) {
        this.onError(err);
      }
    }
  }

  async speak(text, isFinal = false) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) {
      throw new Error('Cartesia TTS not connected');
    }

    this._cancelled = false;

    // Generate a context ID for this conversation turn if not set
    if (!this._contextId) {
      this._contextId = this._generateContextId();
    }

    const message = {
      model_id: this._modelId,
      transcript: text,
      voice: {
        mode: 'id',
        id: this._voiceId,
      },
      output_format: {
        container: 'raw',
        encoding: 'pcm_f32le',
        sample_rate: this._sampleRate,
      },
      context_id: this._contextId,
      continue: !isFinal,
    };

    this._ws.send(JSON.stringify(message));
  }

  cancel() {
    this._cancelled = true;
    this._contextId = null;

    // Send cancel message if connected
    if (this._ws && this._ws.readyState === WebSocket.OPEN && this._contextId) {
      try {
        this._ws.send(JSON.stringify({
          context_id: this._contextId,
          cancel: true,
        }));
      } catch {
        // Ignore send errors during cancel
      }
    }
  }

  /**
   * Reset context for a new conversation turn.
   */
  resetContext() {
    this._contextId = null;
    this._cancelled = false;
  }

  disconnect() {
    this._cancelled = true;
    if (this._ws) {
      this._ws.close(1000, 'Client disconnect');
      this._ws = null;
    }
    this.connected = false;
    this._contextId = null;
  }

  /**
   * Set the voice to use.
   * @param {string} voiceId - Cartesia voice ID
   */
  setVoice(voiceId) {
    this._voiceId = voiceId;
  }

  _generateContextId() {
    return 'ctx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
}

module.exports = CartesiaTTS;

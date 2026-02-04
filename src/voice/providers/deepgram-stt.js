const WebSocket = require('ws');
const STTProvider = require('./stt-provider');

/**
 * Deepgram Nova-3 WebSocket streaming STT provider.
 *
 * Connects to wss://api.deepgram.com/v1/listen with:
 * - model=nova-3
 * - encoding=linear16, sample_rate=16000, channels=1
 * - interim_results=true for partial transcripts
 * - utterance_end_ms=1000 for end-of-utterance detection
 * - vad_events=true for speech start detection
 */
class DeepgramSTT extends STTProvider {
  constructor(config = {}) {
    super(config);
    this._ws = null;
    this._paused = false;
    this._reconnectAttempts = 0;
    this._maxReconnectAttempts = 3;
    this._keepAliveInterval = null;
  }

  async connect() {
    const apiKey = this.config.apiKey;
    if (!apiKey) {
      throw new Error('Deepgram API key is required');
    }

    const params = new URLSearchParams({
      model: 'nova-3',
      encoding: 'linear16',
      sample_rate: '16000',
      channels: '1',
      interim_results: 'true',
      utterance_end_ms: '1000',
      vad_events: 'true',
      punctuate: 'true',
      smart_format: 'true',
    });

    const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

    return new Promise((resolve, reject) => {
      this._ws = new WebSocket(url, {
        headers: {
          Authorization: `Token ${apiKey}`,
        },
      });

      this._ws.on('open', () => {
        this.connected = true;
        this._reconnectAttempts = 0;

        // Send keep-alive every 8 seconds to prevent timeout
        this._keepAliveInterval = setInterval(() => {
          if (this._ws && this._ws.readyState === WebSocket.OPEN) {
            this._ws.send(JSON.stringify({ type: 'KeepAlive' }));
          }
        }, 8000);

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

      this._ws.on('close', (code, reason) => {
        this.connected = false;
        this._clearKeepAlive();

        // Attempt reconnect on unexpected close
        if (code !== 1000 && this._reconnectAttempts < this._maxReconnectAttempts) {
          this._reconnectAttempts++;
          setTimeout(() => {
            this.connect().catch((err) => {
              if (this.onError) {
                this.onError(err);
              }
            });
          }, 1000 * this._reconnectAttempts);
        }
      });
    });
  }

  _handleMessage(rawData) {
    try {
      const msg = JSON.parse(rawData.toString());

      switch (msg.type) {
        case 'Results': {
          const alt = msg.channel?.alternatives?.[0];
          if (!alt) return;

          const text = alt.transcript;
          if (!text || text.trim().length === 0) return;

          const isFinal = msg.is_final === true;

          if (this.onTranscript) {
            this.onTranscript({ text: text.trim(), isFinal });
          }
          break;
        }

        case 'SpeechStarted': {
          if (this.onSpeechStarted) {
            this.onSpeechStarted();
          }
          break;
        }

        case 'UtteranceEnd': {
          if (this.onUtteranceEnd) {
            this.onUtteranceEnd();
          }
          break;
        }

        case 'Error': {
          if (this.onError) {
            this.onError(new Error(msg.description || 'Deepgram error'));
          }
          break;
        }
      }
    } catch (err) {
      if (this.onError) {
        this.onError(err);
      }
    }
  }

  sendAudio(audioChunk) {
    if (this._paused) return;
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;

    // audioChunk should be a Buffer of 16-bit PCM data
    const buffer = Buffer.isBuffer(audioChunk)
      ? audioChunk
      : Buffer.from(audioChunk);

    this._ws.send(buffer);
  }

  pause() {
    this._paused = true;
  }

  resume() {
    this._paused = false;
  }

  disconnect() {
    this._clearKeepAlive();
    this._reconnectAttempts = this._maxReconnectAttempts; // Prevent reconnect

    if (this._ws) {
      // Send close message to finalize
      if (this._ws.readyState === WebSocket.OPEN) {
        this._ws.send(JSON.stringify({ type: 'CloseStream' }));
      }
      this._ws.close(1000, 'Client disconnect');
      this._ws = null;
    }
    this.connected = false;
  }

  _clearKeepAlive() {
    if (this._keepAliveInterval) {
      clearInterval(this._keepAliveInterval);
      this._keepAliveInterval = null;
    }
  }
}

module.exports = DeepgramSTT;

/**
 * Base interface for Speech-to-Text providers.
 * All STT providers must implement these methods.
 */
class STTProvider {
  constructor(config = {}) {
    this.config = config;
    this.onTranscript = null;      // callback({ text, isFinal })
    this.onSpeechStarted = null;   // callback() - VAD detected speech
    this.onUtteranceEnd = null;    // callback() - User stopped speaking
    this.onError = null;           // callback(error)
    this.connected = false;
  }

  /**
   * Connect to the STT service.
   * @returns {Promise<void>}
   */
  async connect() {
    throw new Error('STTProvider.connect() must be implemented');
  }

  /**
   * Send audio data to the STT service.
   * @param {Buffer|ArrayBuffer} audioChunk - PCM audio data
   */
  sendAudio(audioChunk) {
    throw new Error('STTProvider.sendAudio() must be implemented');
  }

  /**
   * Disconnect from the STT service.
   */
  disconnect() {
    throw new Error('STTProvider.disconnect() must be implemented');
  }

  /**
   * Temporarily pause transcription (e.g., during TTS playback).
   */
  pause() {
    // Default: no-op, override if provider supports it
  }

  /**
   * Resume transcription after pause.
   */
  resume() {
    // Default: no-op, override if provider supports it
  }
}

module.exports = STTProvider;

/**
 * Base interface for Text-to-Speech providers.
 * All TTS providers must implement these methods.
 */
class TTSProvider {
  constructor(config = {}) {
    this.config = config;
    this.onAudioChunk = null;  // callback(ArrayBuffer) - PCM audio data
    this.onDone = null;        // callback() - Finished speaking current text
    this.onError = null;       // callback(error)
    this.connected = false;
  }

  /**
   * Connect to the TTS service.
   * @returns {Promise<void>}
   */
  async connect() {
    throw new Error('TTSProvider.connect() must be implemented');
  }

  /**
   * Send text to be synthesized into speech.
   * @param {string} text - Text to synthesize
   * @param {boolean} isFinal - Whether this is the last chunk of text
   * @returns {Promise<void>}
   */
  async speak(text, isFinal = false) {
    throw new Error('TTSProvider.speak() must be implemented');
  }

  /**
   * Cancel any in-progress synthesis and discard pending audio.
   */
  cancel() {
    throw new Error('TTSProvider.cancel() must be implemented');
  }

  /**
   * Disconnect from the TTS service.
   */
  disconnect() {
    throw new Error('TTSProvider.disconnect() must be implemented');
  }
}

module.exports = TTSProvider;

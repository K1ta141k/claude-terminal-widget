/**
 * Microphone capture using getUserMedia + AudioWorklet.
 * Captures mic audio, resamples to 16kHz 16-bit PCM, and emits chunks via callback.
 */

// Capture the script base URL at load time (document.currentScript is only available during eval)
const _micCaptureBaseUrl = (function() {
  if (document.currentScript && document.currentScript.src) {
    return document.currentScript.src.replace(/[^/]*$/, '');
  }
  return new URL('./voice/', window.location.href).href;
})();

class MicCapture {
  constructor() {
    this._stream = null;
    this._audioContext = null;
    this._workletNode = null;
    this._sourceNode = null;
    this.onAudioChunk = null; // callback(ArrayBuffer) - 16kHz int16 PCM
    this._started = false;
  }

  /**
   * Start capturing microphone audio.
   * @returns {Promise<void>}
   */
  async start() {
    if (this._started) return;

    // Request microphone with echo cancellation
    this._stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        sampleRate: { ideal: 16000 },
      },
      video: false,
    });

    this._audioContext = new AudioContext({ sampleRate: 48000 });

    // Load the AudioWorklet processor from the same directory as this script
    const workletUrl = _micCaptureBaseUrl + 'audio-worklet-processor.js';
    await this._audioContext.audioWorklet.addModule(workletUrl);

    // Create source from mic stream
    this._sourceNode = this._audioContext.createMediaStreamSource(this._stream);

    // Create worklet node
    this._workletNode = new AudioWorkletNode(this._audioContext, 'mic-processor', {
      processorOptions: {
        sampleRate: this._audioContext.sampleRate,
      },
    });

    // Handle audio chunks from the worklet
    this._workletNode.port.onmessage = (event) => {
      if (this.onAudioChunk && event.data) {
        this.onAudioChunk(event.data);
      }
    };

    // Connect: mic -> worklet
    this._sourceNode.connect(this._workletNode);
    // Worklet doesn't need to connect to destination (no output)
    this._workletNode.connect(this._audioContext.destination);

    this._started = true;
  }

  /**
   * Stop capturing and release resources.
   */
  stop() {
    if (this._workletNode) {
      this._workletNode.port.postMessage('stop');
      this._workletNode.disconnect();
      this._workletNode = null;
    }

    if (this._sourceNode) {
      this._sourceNode.disconnect();
      this._sourceNode = null;
    }

    if (this._stream) {
      this._stream.getTracks().forEach((track) => track.stop());
      this._stream = null;
    }

    if (this._audioContext) {
      this._audioContext.close().catch(() => {});
      this._audioContext = null;
    }

    this._started = false;
  }

  /**
   * Check if mic is currently capturing.
   * @returns {boolean}
   */
  isActive() {
    return this._started;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MicCapture;
}

/**
 * Audio playback queue using Web Audio API.
 * Receives PCM audio chunks and plays them sequentially.
 * Supports immediate flushing (clear queue) for interrupts.
 *
 * Expects PCM float32 LE audio at 24kHz sample rate.
 */
class AudioPlayback {
  constructor(options = {}) {
    this._sampleRate = options.sampleRate || 24000;
    this._audioContext = null;
    this._queue = [];
    this._playing = false;
    this._currentSource = null;
    this._nextStartTime = 0;
    this._maxQueueDepth = options.maxQueueDepth || 50; // ~10 seconds at typical chunk size
    this.onPlaybackStarted = null;  // callback()
    this.onPlaybackEnded = null;    // callback()
    this.onQueueEmpty = null;       // callback()
  }

  /**
   * Initialize the audio context. Must be called after user gesture.
   */
  init() {
    if (!this._audioContext) {
      this._audioContext = new AudioContext({ sampleRate: this._sampleRate });
    }
  }

  /**
   * Queue a PCM audio chunk for playback.
   * @param {ArrayBuffer} pcmData - Float32 LE PCM audio data
   */
  enqueue(pcmData) {
    if (!this._audioContext) {
      this.init();
    }

    // Enforce max queue depth to prevent memory issues
    if (this._queue.length >= this._maxQueueDepth) {
      this._queue.shift(); // Drop oldest
    }

    this._queue.push(pcmData);

    if (!this._playing) {
      this._playing = true;
      if (this.onPlaybackStarted) {
        this.onPlaybackStarted();
      }
      this._playNext();
    }
  }

  /**
   * Play the next chunk in the queue.
   */
  _playNext() {
    if (this._queue.length === 0) {
      this._playing = false;
      this._currentSource = null;
      this._nextStartTime = 0;
      if (this.onPlaybackEnded) {
        this.onPlaybackEnded();
      }
      if (this.onQueueEmpty) {
        this.onQueueEmpty();
      }
      return;
    }

    const pcmData = this._queue.shift();

    try {
      // Convert to Float32Array - handle both ArrayBuffer and Uint8Array from IPC
      const buffer = pcmData instanceof ArrayBuffer ? pcmData : pcmData.buffer || pcmData;
      const float32 = new Float32Array(buffer);

      // Create audio buffer
      const audioBuffer = this._audioContext.createBuffer(1, float32.length, this._sampleRate);
      audioBuffer.getChannelData(0).set(float32);

      // Create source node
      const source = this._audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this._audioContext.destination);

      // Schedule playback
      const currentTime = this._audioContext.currentTime;
      const startTime = Math.max(currentTime, this._nextStartTime);
      source.start(startTime);

      // Track when this chunk ends for seamless scheduling
      this._nextStartTime = startTime + audioBuffer.duration;
      this._currentSource = source;

      // When this chunk ends, play next
      source.onended = () => {
        if (this._currentSource === source) {
          this._playNext();
        }
      };
    } catch (err) {
      console.error('Audio playback error:', err);
      // Try next chunk
      this._playNext();
    }
  }

  /**
   * Immediately stop playback and clear the queue. Used for interrupts.
   */
  flush() {
    this._queue = [];

    if (this._currentSource) {
      try {
        this._currentSource.stop();
      } catch {
        // Already stopped
      }
      this._currentSource = null;
    }

    this._playing = false;
    this._nextStartTime = 0;
  }

  /**
   * Check if audio is currently playing or queued.
   * @returns {boolean}
   */
  isPlaying() {
    return this._playing;
  }

  /**
   * Get the current queue depth.
   * @returns {number}
   */
  queueLength() {
    return this._queue.length;
  }

  /**
   * Clean up the audio context.
   */
  destroy() {
    this.flush();
    if (this._audioContext) {
      this._audioContext.close().catch(() => {});
      this._audioContext = null;
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AudioPlayback;
}

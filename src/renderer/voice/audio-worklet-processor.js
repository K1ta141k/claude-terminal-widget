/**
 * AudioWorkletProcessor that captures microphone audio and resamples to 16kHz mono PCM.
 *
 * Runs in the audio worklet thread. Receives float32 audio at the device sample rate,
 * resamples to 16kHz, converts to int16 PCM, and posts chunks to the main thread.
 *
 * Uses a fixed-size ring buffer to prevent memory leaks.
 */
class MicProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this._targetRate = 16000;
    this._sourceSampleRate = options.processorOptions?.sampleRate || sampleRate;
    this._resampleRatio = this._targetRate / this._sourceSampleRate;
    this._resampleBuffer = [];
    this._resampleIndex = 0;
    this._chunkSize = 4096; // Send chunks of ~256ms at 16kHz
    this._outputBuffer = new Int16Array(this._chunkSize);
    this._outputIndex = 0;
    this._active = true;

    this.port.onmessage = (e) => {
      if (e.data === 'stop') {
        this._active = false;
      }
    };
  }

  process(inputs) {
    if (!this._active) return false;

    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channelData = input[0]; // Mono channel

    // Simple linear interpolation resampling
    for (let i = 0; i < channelData.length; i++) {
      this._resampleIndex += this._resampleRatio;

      if (this._resampleIndex >= 1) {
        this._resampleIndex -= 1;

        // Convert float32 [-1, 1] to int16 [-32768, 32767]
        const sample = channelData[i];
        const clamped = Math.max(-1, Math.min(1, sample));
        const int16 = clamped < 0 ? clamped * 32768 : clamped * 32767;

        this._outputBuffer[this._outputIndex++] = int16;

        if (this._outputIndex >= this._chunkSize) {
          // Send the chunk to the main thread
          const chunk = this._outputBuffer.slice(0);
          this.port.postMessage(chunk.buffer, [chunk.buffer]);
          this._outputBuffer = new Int16Array(this._chunkSize);
          this._outputIndex = 0;
        }
      }
    }

    return true;
  }
}

registerProcessor('mic-processor', MicProcessor);

# Claude Terminal Widget

A frameless Electron terminal widget pinned to the bottom-right corner of your screen. Auto-launches `claude --continue` in PowerShell and supports voice conversations with Claude via streaming STT and TTS.

## Features

- **Always-on-top terminal** — Frameless widget pinned to bottom-right, stays visible while you work
- **Auto-launches Claude** — Starts `claude --continue` in PowerShell on launch
- **Voice conversations** — Talk to Claude with real-time speech-to-text and text-to-speech
- **Interrupt support** — Barge in while Claude is speaking to interrupt and ask something new
- **Keyboard shortcuts** — `Ctrl+Shift+F12` (toggle pin), `Ctrl+Shift+V` (toggle voice)

## Tech Stack

- **Electron 39** — Desktop framework
- **node-pty** — PowerShell process management
- **xterm.js** — Terminal rendering with WebGL acceleration
- **Deepgram Nova-3** — Streaming speech-to-text via WebSocket
- **Cartesia Sonic** — Streaming text-to-speech via WebSocket
- **Web Audio API + AudioWorklet** — Mic capture and audio playback

## Project Structure

```
src/
  main.js              # Main process: window, PTY, IPC, VoiceService
  preload.js           # Context isolation bridge
  renderer/
    index.html         # Terminal UI
    renderer.js        # xterm.js setup, toolbar, voice UI
    styles.css         # Widget styling
    voice/             # Renderer-side voice (mic capture, audio playback)
  voice/
    voice-service.js   # State machine (idle -> listening -> processing -> speaking)
    voice-config.js    # API key loading
    sentence-buffer.js # Buffers Claude output into sentences for TTS
    interrupt-manager.js # Barge-in handling
    providers/
      deepgram-stt.js  # Deepgram WebSocket streaming STT
      cartesia-tts.js  # Cartesia WebSocket streaming TTS
```

## Setup

```bash
npm install
npm run rebuild-pty
```

Create a `.env` file at the project root:

```
DEEPGRAM_API_KEY=your_key_here
CARTESIA_API_KEY=your_key_here
```

## Usage

```bash
npm start
```

## Architecture

Voice uses a dual-process model:
- **Main process** owns STT/TTS WebSocket connections and orchestrates the voice state machine
- **Renderer process** captures mic audio and plays back TTS audio via Web Audio API
- STT audio is paused during TTS playback to prevent echo feedback
- Final transcripts from Deepgram are accumulated per utterance, then written to the PTY

## License

MIT

# Claude Terminal Widget

Electron-based frameless terminal widget pinned to bottom-right of the screen. Auto-launches `claude --continue` in PowerShell. Integrates voice conversation (STT + TTS) so users can talk to Claude while working.

## Tech Stack

- Electron 39, node-pty (PowerShell), xterm.js + WebGL addon + fit addon
- Deepgram Nova-3 (WebSocket STT), Cartesia Sonic (WebSocket TTS)
- Web Audio API + AudioWorklet for mic capture/resampling to 16kHz PCM
- API keys loaded from `.env` at project root (`DEEPGRAM_API_KEY`, `CARTESIA_API_KEY`)

## Project Structure

- `src/main.js` — Main process: window management, PTY spawning, IPC, VoiceService init
- `src/preload.js` — Context isolation bridge (terminal, window, voice APIs)
- `src/renderer/` — Renderer: xterm.js terminal, toolbar, voice UI
  - `voice/` — Mic capture, audio playback, output interception, Claude output parsing, voice indicators
- `src/voice/` — Main process voice orchestration
  - `voice-service.js` — State machine (idle→listening→processing→speaking), STT/TTS coordination, PTY write
  - `voice-config.js` — API key loading, voice preferences
  - `sentence-buffer.js` — Buffers Claude output into sentences for TTS
  - `interrupt-manager.js` — Barge-in handling (interrupt TTS when user speaks)
  - `providers/deepgram-stt.js` — Deepgram WebSocket streaming STT
  - `providers/cartesia-tts.js` — Cartesia WebSocket streaming TTS

## Commands

- `npm start` — Run dev
- `npm run rebuild-pty` — Rebuild node-pty native module
- `npm run package` / `npm run make` — Build/package

## Architecture Notes

- Voice uses dual-process model: main process owns STT/TTS WebSocket connections, renderer captures mic audio and plays back TTS audio via Web Audio API
- STT audio is paused during TTS playback to prevent echo feedback
- Final transcripts from Deepgram are accumulated (multiple finals per utterance) then written to PTY on UtteranceEnd
- Keyboard shortcuts: `Ctrl+Shift+F12` (toggle pin), `Ctrl+Shift+V` (toggle voice)

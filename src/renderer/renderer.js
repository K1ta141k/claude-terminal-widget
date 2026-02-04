try {
  // xterm.js UMD assigns exports to globalThis (window in browser)
  const Terminal = globalThis.Terminal || window.Terminal;
  const FitAddonModule = self.FitAddon || window.FitAddon;
  const WebglAddonModule = self.WebglAddon || window.WebglAddon;

  if (!Terminal) throw new Error('Terminal class not found on globalThis');

  const FitAddon = FitAddonModule.FitAddon || FitAddonModule;
  const WebglAddon = WebglAddonModule ? (WebglAddonModule.WebglAddon || WebglAddonModule) : null;

  const terminal = new Terminal({
    cursorBlink: true,
    cursorStyle: 'bar',
    fontSize: 14,
    fontFamily: 'Consolas, "Cascadia Code", "Courier New", monospace',
    theme: {
      background: '#1a1a2e',
      foreground: '#e0e0e0',
      cursor: '#c4a36e',
      cursorAccent: '#1a1a2e',
      selectionBackground: '#c4a36e44',
      black: '#1a1a2e',
      red: '#ff6b6b',
      green: '#6bcb77',
      yellow: '#ffd93d',
      blue: '#4d96ff',
      magenta: '#c77dff',
      cyan: '#6ef3d6',
      white: '#e0e0e0',
      brightBlack: '#4a4a6a',
      brightRed: '#ff8787',
      brightGreen: '#85e89d',
      brightYellow: '#ffe066',
      brightBlue: '#79b8ff',
      brightMagenta: '#d9a8ff',
      brightCyan: '#97ffea',
      brightWhite: '#ffffff',
    },
  });

  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);

  const container = document.getElementById('terminal-container');
  terminal.open(container);

  // Try WebGL renderer, fall back to DOM
  if (WebglAddon) {
    try {
      const webglAddon = new WebglAddon();
      webglAddon.onContextLoss(() => {
        webglAddon.dispose();
      });
      terminal.loadAddon(webglAddon);
    } catch (e) {
      console.warn('WebGL addon failed, using DOM renderer:', e.message);
    }
  }

  fitAddon.fit();

  // Initialize voice controller
  let voiceController = null;
  try {
    voiceController = new VoiceController(window.electronAPI, terminal);
    voiceController.init();
  } catch (e) {
    console.warn('Voice controller init failed:', e.message);
  }

  // Pipe data between terminal and PTY
  window.electronAPI.onData((data) => {
    terminal.write(data);
    // Feed terminal output to voice interceptor
    if (voiceController) {
      voiceController.feedTerminalData(data);
    }
  });

  terminal.onData((data) => {
    window.electronAPI.sendInput(data);
  });

  // Handle PTY exit
  window.electronAPI.onExit((code) => {
    terminal.write(`\r\n\x1b[90m[Process exited with code ${code}. Press any key to close.]\x1b[0m\r\n`);
    terminal.onKey(() => {
      window.electronAPI.close();
    });
  });

  // Resize handling
  const resizeObserver = new ResizeObserver(() => {
    fitAddon.fit();
    const { cols, rows } = terminal;
    window.electronAPI.sendResize(cols, rows);
  });
  resizeObserver.observe(container);

  // Toolbar buttons
  document.getElementById('btn-pin').addEventListener('click', () => {
    window.electronAPI.togglePin();
  });

  document.getElementById('btn-minimize').addEventListener('click', () => {
    window.electronAPI.minimize();
  });

  document.getElementById('btn-close').addEventListener('click', () => {
    window.electronAPI.close();
  });

  // Pin state visual feedback
  window.electronAPI.onPinChanged((pinned) => {
    const btn = document.getElementById('btn-pin');
    btn.classList.toggle('active', pinned);
    btn.title = pinned ? 'Unpin (Ctrl+Shift+F12)' : 'Pin on top (Ctrl+Shift+F12)';
  });

  // Listen for voice toggle shortcut from main process (global Ctrl+Shift+V)
  if (window.electronAPI.voice) {
    window.electronAPI.voice.onToggleShortcut(() => {
      if (voiceController) {
        voiceController.toggle();
      }
    });
  }

  // Also handle Ctrl+Shift+V locally when window is focused
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === 'V') {
      e.preventDefault();
      if (voiceController) {
        voiceController.toggle();
      }
    }
  });

  // Focus terminal on load
  terminal.focus();

} catch (err) {
  console.error('Renderer init error:', err);
  document.getElementById('terminal-container').innerText = 'Error: ' + err.message;
}

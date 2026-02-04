/**
 * State machine that classifies terminal output into categories,
 * determining what should be spoken via TTS vs skipped.
 *
 * States:
 *   IDLE        - Waiting for output (shell prompt, user typing)
 *   CLAUDE_PROSE - Claude's text response -> SPEAK
 *   CODE_BLOCK  - Inside ``` fences -> announce once, skip content
 *   TOOL_OUTPUT - Tool results, file diffs -> skip
 *   THINKING    - Claude thinking/loading -> skip
 */
class ClaudeOutputParser {
  constructor() {
    this.state = 'IDLE';
    this.codeBlockLang = null;
    this.codeBlockAnnounced = false;
    this.pendingText = '';
    this.lineBuffer = '';
    this.onSpeakable = null; // callback(text) for text that should be spoken
    this._skipPatterns = [
      // Shell prompts (PowerShell, cmd, bash)
      /^PS [A-Z]:\\.*>/,
      /^[A-Z]:\\.*>/,
      /^\$\s/,
      /^>\s*$/,
      // Claude CLI chrome
      /^╭─/,
      /^│\s*$/,
      /^╰─/,
      /^├─/,
      /^❯/,
      /^⏺/,
      /^\s*\d+\.\d+s\s*$/,
      // Spinner / progress lines
      /^⠋|^⠙|^⠹|^⠸|^⠼|^⠴|^⠦|^⠧|^⠇|^⠏/,
      // Tool use headers
      /^Read\s/,
      /^Write\s/,
      /^Edit\s/,
      /^Bash\s/,
      /^Glob\s/,
      /^Grep\s/,
      /^Search\s/,
      /^Task\s/,
      /^TodoRead/,
      /^TodoWrite/,
      // File paths and diff markers
      /^[+-]{3}\s[ab]\//,
      /^@@\s/,
      /^diff --/,
      // Empty or whitespace-only
      /^\s*$/,
    ];

    this._toolOutputPatterns = [
      /^─{3,}/,      // Horizontal rules
      /^\s*\d+│/,    // Line-numbered output
      /^\s*│\s*\d+/, // Numbered lines in boxes
      /^>\s.*$/,     // Quoted/indented tool output
    ];
  }

  /**
   * Feed raw terminal data (already ANSI-stripped) to the parser.
   * @param {string} cleanText - ANSI-stripped terminal text
   */
  feed(cleanText) {
    // Process character by character, splitting on newlines
    for (const char of cleanText) {
      if (char === '\r') {
        // Carriage return without newline = spinner/progress rewrite -> skip
        this.lineBuffer = '';
        continue;
      }

      if (char === '\n') {
        this._processLine(this.lineBuffer);
        this.lineBuffer = '';
        continue;
      }

      this.lineBuffer += char;
    }
  }

  /**
   * Process a complete line of ANSI-stripped text.
   * @param {string} line
   */
  _processLine(line) {
    const trimmed = line.trim();

    // Check for code block toggles (``` markers)
    if (trimmed.startsWith('```')) {
      if (this.state === 'CODE_BLOCK') {
        // Exiting code block
        this.state = 'CLAUDE_PROSE';
        this.codeBlockLang = null;
        this.codeBlockAnnounced = false;
        return;
      } else {
        // Entering code block
        this.state = 'CODE_BLOCK';
        this.codeBlockLang = trimmed.slice(3).trim() || 'code';
        this.codeBlockAnnounced = false;
        // Announce the code block once
        if (this.onSpeakable) {
          const lang = this.codeBlockLang === 'code' ? 'a' : `a ${this.codeBlockLang}`;
          this.onSpeakable(`[${lang} code block]`);
        }
        this.codeBlockAnnounced = true;
        return;
      }
    }

    // If inside code block, skip content
    if (this.state === 'CODE_BLOCK') {
      return;
    }

    // Check skip patterns (prompts, spinners, tool headers, empty lines)
    for (const pattern of this._skipPatterns) {
      if (pattern.test(trimmed)) {
        // If we were in CLAUDE_PROSE, flush any pending text
        if (this.state === 'CLAUDE_PROSE' && this.pendingText.trim()) {
          this._emitPending();
        }
        this.state = 'IDLE';
        return;
      }
    }

    // Check tool output patterns
    for (const pattern of this._toolOutputPatterns) {
      if (pattern.test(trimmed)) {
        if (this.state === 'CLAUDE_PROSE' && this.pendingText.trim()) {
          this._emitPending();
        }
        this.state = 'TOOL_OUTPUT';
        return;
      }
    }

    // If we're in TOOL_OUTPUT state, stay there until we see something
    // that looks like Claude prose (a regular text line)
    if (this.state === 'TOOL_OUTPUT') {
      // Check if this looks like prose (starts with letter, decent length)
      if (/^[A-Z]/.test(trimmed) && trimmed.length > 15) {
        this.state = 'CLAUDE_PROSE';
        this.pendingText = trimmed + ' ';
        return;
      }
      // Still tool output
      return;
    }

    // Default: treat as Claude prose if it looks like natural language
    if (this._looksLikeProse(trimmed)) {
      this.state = 'CLAUDE_PROSE';
      this.pendingText += trimmed + ' ';

      // Check if we have a complete sentence to emit
      this._checkForSentenceBoundary();
    }
  }

  /**
   * Heuristic: does this line look like natural language prose?
   */
  _looksLikeProse(line) {
    if (line.length < 2) return false;
    // Must start with a letter, number, or common prose starters
    if (!/^[A-Za-z0-9"'([]/.test(line)) return false;
    // Should contain spaces (not a file path or command)
    if (line.length > 10 && !line.includes(' ')) return false;
    // Not a file path
    if (/^[A-Z]:\\/.test(line) || /^\/[a-z]/.test(line)) return false;
    return true;
  }

  /**
   * Check if pending text contains sentence boundaries and emit complete sentences.
   */
  _checkForSentenceBoundary() {
    // Look for sentence-ending punctuation followed by space
    const match = this.pendingText.match(/^(.*?[.!?])\s+(.*)$/s);
    if (match) {
      const sentence = match[1].trim();
      const remainder = match[2];
      if (sentence.length > 0 && this.onSpeakable) {
        this.onSpeakable(sentence);
      }
      this.pendingText = remainder;
    }
  }

  /**
   * Emit any remaining pending text.
   */
  _emitPending() {
    const text = this.pendingText.trim();
    if (text.length > 0 && this.onSpeakable) {
      this.onSpeakable(text);
    }
    this.pendingText = '';
  }

  /**
   * Force flush any pending text (e.g., when Claude's response ends).
   */
  flush() {
    this._emitPending();
    this.lineBuffer = '';
  }

  /**
   * Reset parser state (e.g., on interrupt).
   */
  reset() {
    this.state = 'IDLE';
    this.codeBlockLang = null;
    this.codeBlockAnnounced = false;
    this.pendingText = '';
    this.lineBuffer = '';
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ClaudeOutputParser;
}

/**
 * Strips ANSI escape codes from terminal output.
 * Handles CSI sequences, OSC sequences, and other control codes.
 */
class AnsiStripper {
  /**
   * Strip all ANSI escape codes from a string.
   * @param {string} text - Raw terminal output with ANSI codes
   * @returns {string} Clean text without escape codes
   */
  static strip(text) {
    // CSI sequences: ESC [ ... final_byte
    // Matches: ESC[ (params) (intermediate) final
    text = text.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');

    // OSC sequences: ESC ] ... (ST or BEL)
    // ST = ESC \ or 0x9C, BEL = 0x07
    text = text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');

    // ESC followed by single character (e.g., ESC M, ESC D, ESC 7, ESC 8)
    text = text.replace(/\x1b[^[\]()][^\x1b]?/g, '');

    // DCS sequences: ESC P ... ST
    text = text.replace(/\x1bP[^\x1b]*\x1b\\/g, '');

    // APC, PM, SOS sequences
    text = text.replace(/\x1b[_^X][^\x1b]*\x1b\\/g, '');

    // Remaining standalone ESC
    text = text.replace(/\x1b/g, '');

    // Control characters except \n, \r, \t
    text = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');

    return text;
  }

  /**
   * Strip ANSI codes and also collapse whitespace for cleaner parsing.
   * @param {string} text
   * @returns {string}
   */
  static stripAndNormalize(text) {
    let clean = AnsiStripper.strip(text);
    // Collapse multiple spaces (but preserve newlines)
    clean = clean.replace(/[^\S\n]+/g, ' ');
    // Remove trailing spaces on each line
    clean = clean.replace(/ +\n/g, '\n');
    return clean;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AnsiStripper;
}

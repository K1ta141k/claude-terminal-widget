const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

/**
 * Voice configuration manager.
 * Phase 1: Reads API keys from environment variables.
 * Later: Stores encrypted config in userData directory.
 */
class VoiceConfig {
  constructor() {
    this._configPath = null;
    this._config = {
      enabled: false,
      sttProvider: 'deepgram',
      ttsProvider: 'cartesia',
      interruptMode: 'polite',  // 'polite' or 'aggressive'
      deepgramApiKey: '',
      cartesiaApiKey: '',
      cartesiaVoiceId: 'a0e99841-438c-4a64-b679-ae501e7d6091',
      sttSampleRate: 16000,
      ttsSampleRate: 24000,
    };
  }

  /**
   * Load configuration from environment and/or config file.
   */
  load() {
    // Phase 1: Environment variables take priority
    this._config.deepgramApiKey = process.env.DEEPGRAM_API_KEY || this._config.deepgramApiKey;
    this._config.cartesiaApiKey = process.env.CARTESIA_API_KEY || this._config.cartesiaApiKey;

    // Try loading from config file
    try {
      this._configPath = path.join(app.getPath('userData'), 'voice-config.json');
      if (fs.existsSync(this._configPath)) {
        const raw = fs.readFileSync(this._configPath, 'utf-8');
        const saved = JSON.parse(raw);

        // Merge saved config (non-sensitive fields)
        if (saved.interruptMode) this._config.interruptMode = saved.interruptMode;
        if (saved.cartesiaVoiceId) this._config.cartesiaVoiceId = saved.cartesiaVoiceId;
        if (saved.sttProvider) this._config.sttProvider = saved.sttProvider;
        if (saved.ttsProvider) this._config.ttsProvider = saved.ttsProvider;

        // Decrypt API keys if stored encrypted
        if (saved.encryptedDeepgramKey && safeStorage.isEncryptionAvailable()) {
          try {
            const decrypted = safeStorage.decryptString(Buffer.from(saved.encryptedDeepgramKey, 'base64'));
            if (!this._config.deepgramApiKey) {
              this._config.deepgramApiKey = decrypted;
            }
          } catch {
            // Ignore decryption failures
          }
        }
        if (saved.encryptedCartesiaKey && safeStorage.isEncryptionAvailable()) {
          try {
            const decrypted = safeStorage.decryptString(Buffer.from(saved.encryptedCartesiaKey, 'base64'));
            if (!this._config.cartesiaApiKey) {
              this._config.cartesiaApiKey = decrypted;
            }
          } catch {
            // Ignore decryption failures
          }
        }
      }
    } catch {
      // Config file doesn't exist or is invalid - use defaults
    }
  }

  /**
   * Save non-sensitive configuration to disk.
   */
  save() {
    if (!this._configPath) return;

    const toSave = {
      interruptMode: this._config.interruptMode,
      cartesiaVoiceId: this._config.cartesiaVoiceId,
      sttProvider: this._config.sttProvider,
      ttsProvider: this._config.ttsProvider,
    };

    // Encrypt and save API keys if available
    if (safeStorage.isEncryptionAvailable()) {
      if (this._config.deepgramApiKey && !process.env.DEEPGRAM_API_KEY) {
        toSave.encryptedDeepgramKey = safeStorage.encryptString(this._config.deepgramApiKey).toString('base64');
      }
      if (this._config.cartesiaApiKey && !process.env.CARTESIA_API_KEY) {
        toSave.encryptedCartesiaKey = safeStorage.encryptString(this._config.cartesiaApiKey).toString('base64');
      }
    }

    try {
      fs.writeFileSync(this._configPath, JSON.stringify(toSave, null, 2));
    } catch {
      // Ignore write errors
    }
  }

  /**
   * Update configuration.
   * @param {object} updates - Key-value pairs to update
   */
  update(updates) {
    Object.assign(this._config, updates);
    this.save();
  }

  /**
   * Get a config value.
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    return this._config[key];
  }

  /**
   * Get the full config (without sensitive data for renderer).
   * @returns {object}
   */
  getPublicConfig() {
    return {
      enabled: this._config.enabled,
      sttProvider: this._config.sttProvider,
      ttsProvider: this._config.ttsProvider,
      interruptMode: this._config.interruptMode,
      cartesiaVoiceId: this._config.cartesiaVoiceId,
      hasDeepgramKey: !!this._config.deepgramApiKey,
      hasCartesiaKey: !!this._config.cartesiaApiKey,
    };
  }

  /**
   * Check if voice is ready (has required API keys).
   * @returns {{ ready: boolean, missing: string[] }}
   */
  checkReady() {
    const missing = [];
    if (!this._config.deepgramApiKey) missing.push('DEEPGRAM_API_KEY');
    if (!this._config.cartesiaApiKey) missing.push('CARTESIA_API_KEY');
    return {
      ready: missing.length === 0,
      missing,
    };
  }
}

module.exports = VoiceConfig;

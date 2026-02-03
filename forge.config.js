const { MakerSquirrel } = require('@electron-forge/maker-squirrel');
const { AutoUnpackNativesPlugin } = require('@electron-forge/plugin-auto-unpack-natives');

module.exports = {
  packagerConfig: {
    asar: true,
  },
  rebuildConfig: {
    onlyModules: [],
  },
  plugins: [
    new AutoUnpackNativesPlugin({}),
  ],
  makers: [
    new MakerSquirrel({
      name: 'claude-terminal-widget',
    }),
  ],
};

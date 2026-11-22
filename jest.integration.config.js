const path = require('path');

const baseConfig = require('./package.json').jest;

// The cloudcode checkout PUENTE_CLOUD_CODE points at (see
// test/setup/integrationGlobalSetup.js) is plain CJS; Babel must not touch it.
const cloudCodeRoot = process.env.PUENTE_CLOUD_CODE
  ? path.resolve(path.dirname(process.env.PUENTE_CLOUD_CODE), '..')
  : null;


module.exports = {
  ...baseConfig,
  // Only exclude node_modules/build dirs — integration test files must NOT be excluded
  testPathIgnorePatterns: [
    '/node_modules/',
    '/android/',
    '/ios/',
    '/coverage/',
  ],
  globalSetup: '<rootDir>/test/setup/integrationGlobalSetup.js',
  globalTeardown: '<rootDir>/test/setup/integrationGlobalTeardown.js',
  testRegex: 'integrat(e|ion)\\.test\\.js$',
  testTimeout: 60000,
  // Preserve jest-expo's react-native transform exceptions, plus exclude the
  // cloud code directory (plain CJS; Babel transforms break it).
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base))',
    '/node_modules/react-native-reanimated/plugin/',
    '/puente-node-cloudcode/',
    ...(cloudCodeRoot ? [`^${cloudCodeRoot}/`] : []),
  ],
};

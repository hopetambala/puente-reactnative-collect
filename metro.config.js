// const { getDefaultConfig } = require("@expo/metro-config");

// module.exports = (async () => {
//   const {
//     resolver: { sourceExts, assetExts },
//   } = await getDefaultConfig(__dirname);
//   return {
//     transformer: {
//       babelTransformerPath: require.resolve("react-native-svg-transformer"),
//     },
//     resolver: {
//       assetExts: assetExts.filter((ext) => ext !== "svg"),
//       sourceExts: [...sourceExts, "svg"],
//     },
//   };
// })();

const { getDefaultConfig } = require("expo/metro-config");

const { assertClientConfig } = require("./scripts/check-client-config");

assertClientConfig();

const config = getDefaultConfig(__dirname);

config.transformer.babelTransformerPath = require.resolve("react-native-svg-transformer");
config.resolver.assetExts = config.resolver.assetExts.filter((ext) => ext !== "svg");
config.resolver.sourceExts.push("svg");
// Maestro saves screenshots here. Metro takes each one for a code change and
// covers the app with "Refreshing...", which swallows the test's next tap.
config.resolver.blockList = [].concat(
  config.resolver.blockList ?? [],
  /\/\.claude\/screenshots\/.*/
);

module.exports = config;

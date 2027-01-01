/**
 * ios/ is hand-managed, so `expo prebuild` never brings it up to date with a new
 * SDK. These pin the parts that fail only on a device or on a build server.
 */
const fs = require("fs");
const path = require("path");

const plist = require("@expo/plist").default;
const semver = require("semver");

const root = path.resolve(__dirname, "../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const readJson = (file) => JSON.parse(read(file));

describe("iOS scene life cycle", () => {
  // Without it, an app built with the iOS 27 SDK opens to a black screen on iOS 27.
  it("declares one window scene, handled by SceneDelegate", () => {
    const manifest = plist.parse(read("ios/Collect/Info.plist")).UIApplicationSceneManifest;

    expect(manifest).toEqual({
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      },
    });
  });

  it("compiles SceneDelegate into the app target", () => {
    const project = read("ios/Collect.xcodeproj/project.pbxproj");
    const sources = project.match(/isa = PBXSourcesBuildPhase;[\s\S]*?\);/)[0];

    expect(read("ios/Collect/SceneDelegate.swift")).toContain("ExpoAppSceneDelegate");
    expect(sources).toContain("SceneDelegate.swift in Sources");
  });

  it("leaves the window and React Native start-up to the scene", () => {
    const appDelegate = read("ios/Collect/AppDelegate.swift");

    expect(appDelegate).toContain("ExpoReactNativeFactoryProvider");
    expect(appDelegate).not.toMatch(/UIWindow\(|startReactNative|RCTLinkingManager/);
  });
});

describe("iOS protected features", () => {
  // Apple rejects the upload (error 90683) when the app contains expo-location's
  // motion code without a sentence saying why. Collect does not use it.
  it("leaves out expo-location's motion code, or explains it", () => {
    const leftOut =
      readJson("ios/Podfile.properties.json")["expo.location.motionActivityEnabled"] === "false";
    const explained = Boolean(
      plist.parse(read("ios/Collect/Info.plist")).NSMotionUsageDescription
    );

    expect(leftOut || explained).toBe(true);
  });

  it("uses a switch the installed expo-location still understands", () => {
    expect(read("node_modules/expo-location/ios/ExpoLocation.podspec")).toContain(
      "expo.location.motionActivityEnabled"
    );
  });
});

describe("Node version", () => {
  const supported = readJson("node_modules/expo/package.json").engines.node;

  it("is one the installed Expo SDK supports, locally and on EAS", () => {
    const { development, preview, production } = readJson("eas.json").build;

    [read(".nvmrc").trim(), development.node, preview.node, production.node].forEach((version) => {
      expect({ version, ok: semver.satisfies(version, supported) }).toEqual({ version, ok: true });
    });
  });

  it("is one the installed Expo SDK supports, in every workflow", () => {
    const folder = ".github/workflows";
    const pins = fs
      .readdirSync(path.join(root, folder))
      .flatMap((file) =>
        [...read(`${folder}/${file}`).matchAll(/node-version: '(.+)'/g)].map(([, version]) => ({
          file,
          version,
        }))
      );

    expect(pins.length).toBeGreaterThan(0);
    expect(pins.filter(({ version }) => !semver.intersects(version, supported))).toEqual([]);
  });
});

describe("Android compile SDK", () => {
  it("is not older than the one the installed React Native is built against", () => {
    const [, buildProperties] = readJson("app.json").expo.plugins.find(
      ([name]) => name === "expo-build-properties"
    );
    const versions = read("node_modules/react-native/gradle/libs.versions.toml");

    expect(buildProperties.android.compileSdkVersion).toBeGreaterThanOrEqual(
      Number(versions.match(/compileSdk = "(\d+)"/)[1])
    );
  });
});

describe("Reanimated", () => {
  // Expo SDK 58 asks for 4.7.1. On Android that release keeps an entering view
  // where it was before the safe area was applied, so on most first launches the
  // welcome screen's buttons sat under the navigation bar.
  it("is new enough to keep entering views in place, and `expo install --fix` leaves it alone", () => {
    const { dependencies, expo } = readJson("package.json");

    expect(semver.gte(dependencies["react-native-reanimated"], "4.7.2")).toBe(true);
    expect(expo.install.exclude).toContain("react-native-reanimated");
  });
});

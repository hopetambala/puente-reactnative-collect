const easConfig = require("@app/eas.json");
const { dependencies } = require("@app/package.json");

describe("iOS production build image", () => {
  it("is the image for the installed Expo SDK, so a new Xcode cannot arrive unannounced", () => {
    const sdkMajor = dependencies.expo.match(/\d+/)[0];

    expect(easConfig.build.production.ios.image).toBe(`sdk-${sdkMajor}`);
  });
});

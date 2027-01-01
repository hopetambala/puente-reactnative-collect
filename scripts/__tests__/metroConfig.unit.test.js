/* eslint-env jest */

const path = require("path");

jest.mock("../check-client-config", () => ({ assertClientConfig: jest.fn() }));

const ROOT = path.resolve(__dirname, "../..");

describe("metro.config.js", () => {
  it("does not watch the screenshots the phone tests save", () => {
    // eslint-disable-next-line global-require
    const { resolver } = require("../../metro.config");
    const isIgnored = (file) =>
      [].concat(resolver.blockList).some((pattern) => pattern.test(path.join(ROOT, file)));

    expect(isIgnored(".claude/screenshots/offline-multi-02-offline.png")).toBe(true);
    expect(isIgnored("assets/images/icon.png")).toBe(false);
    expect(isIgnored("App.js")).toBe(false);
  });
});

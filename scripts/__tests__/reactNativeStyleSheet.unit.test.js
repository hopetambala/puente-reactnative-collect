/**
 * A StyleSheet member that React Native has removed reads as `undefined`, and
 * React Native ignores an undefined style. Nothing throws: the view just loses
 * its layout. StyleSheet.absoluteFillObject went this way, and pushed the
 * selected tab's icon out of the tab bar.
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { StyleSheet } = require("react-native");

const root = path.resolve(__dirname, "../..");

it("uses only StyleSheet members the installed React Native has", () => {
  const files = execFileSync("git", ["ls-files", "*.js"], { cwd: root, encoding: "utf8" })
    .trim()
    .split("\n")
    .filter((file) => !file.includes("__tests__") && fs.existsSync(path.join(root, file)));

  const missing = files.flatMap((file) =>
    [...fs.readFileSync(path.join(root, file), "utf8").matchAll(/\bStyleSheet\.(\w+)/g)]
      .filter(([, member]) => StyleSheet[member] === undefined)
      .map(([usage]) => `${file}: ${usage}`)
  );

  expect(missing).toEqual([]);
});

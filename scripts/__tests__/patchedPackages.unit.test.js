/**
 * Expo packages ship their Android code already compiled, so patching one
 * changes nothing unless the package is also built from source.
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "../..");
const { expo } = require("@app/package.json");

it("builds every patched Expo package from source on Android", () => {
  const patched = fs
    .readdirSync(path.join(root, "patches"))
    .filter((file) => file.startsWith("expo-"))
    .map((file) => file.split("+")[0]);

  expect(expo?.autolinking?.android?.buildFromSource ?? []).toEqual(
    expect.arrayContaining(patched)
  );
});

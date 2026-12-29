/* eslint-disable no-console */

/**
 * Keeps environment.js to client-side values, since it is part of the app.
 *
 * metro.config.js calls this, which covers every way of bundling the app. It
 * also runs on its own as the `eas-build-pre-install` hook and in the release
 * and preview workflows, so a bad config stops a build in seconds instead of
 * at the bundling step. Plain Node with no dependencies, because that hook
 * runs before `yarn install`.
 *
 * Usage: node scripts/check-client-config.js [path/to/config]
 */

const fs = require("fs");
const path = require("path");

const DEFAULT_FILE = path.resolve(__dirname, "../environment.js");

const FIELD = /([A-Za-z_$][\w$]*)["']?\s*[:=]/g;

// Compared without case or underscores, so parseMasterKey and PARSE_MASTER_KEY both match.
const SERVER_FIELD = /masterkey|accesskeyid|secretaccesskey|secretkey|privatekey/;

const SERVER_VALUES = [
  ["AWS access key ID", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

const isServerField = (name) => SERVER_FIELD.test(name.replace(/_/g, "").toLowerCase());

/** Returns names and line numbers only, so a value never reaches a build log. */
function findServerValues(contents) {
  return contents.split("\n").flatMap((text, index) => {
    // By name even when empty: an empty field still invites someone to fill it in.
    const fields = [...text.matchAll(FIELD)].map(([, name]) => name).filter(isServerField);
    const values = SERVER_VALUES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

    return [...fields, ...values].map((name) => ({ name, line: index + 1 }));
  });
}

function assertClientConfig(file = DEFAULT_FILE) {
  const label = path.basename(file);

  if (!fs.existsSync(file)) {
    throw new Error(`${label} is missing; copy environment-example.js and fill it in`);
  }

  const found = findServerValues(fs.readFileSync(file, "utf8"));
  if (found.length) {
    throw new Error(
      [
        `${label} holds values that belong on a server, not in the app:`,
        ...found.map(({ name, line }) => `   ${name} (line ${line})`),
        "   Remove them. The app does not read them.",
      ].join("\n")
    );
  }

  return label;
}

module.exports = { assertClientConfig };

if (require.main === module) {
  try {
    console.log(`✅ ${assertClientConfig(process.argv[2])} holds only client-side values`);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  }
}

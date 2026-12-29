const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO_ROOT, "scripts/check-client-config.js");
const read = (file) => fs.readFileSync(path.join(REPO_ROOT, file), "utf8");

// Assembled at runtime so this file never holds a string that looks like a real key.
const FAKE_SUFFIX = "EXAMPLE".repeat(3).slice(0, 16);
const FAKE_AWS_KEY_ID = `AKIA${FAKE_SUFFIX}`;
const FAKE_AWS_SESSION_KEY_ID = `ASIA${FAKE_SUFFIX}`;

// An inspector or warning option inherited from the parent would write to stderr.
const run = (args) =>
  spawnSync(process.execPath, args, {
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
  });

const CLEAN = `
const ENV = { prod: {
  parseAppId: "app-id",
  parseJavascriptKey: "client-key",
  parseServerUrl: "https://parseapi.back4app.com/",
  AWS_LAMBDA_URL: "https://example.com",
} };
export default ENV.prod;
`;

describe("client config check", () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "client-config-"));
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function check(contents) {
    const file = path.join(dir, "environment.js");
    if (contents !== undefined) fs.writeFileSync(file, contents);
    return run([SCRIPT, file]);
  }

  it("accepts a config holding only client-side values", () => {
    const result = check(CLEAN);

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it.each([
    ["parseMasterKey", 'parseMasterKey: "do-not-print-me",'],
    ["masterKey", 'masterKey: "do-not-print-me",'],
    ["accessKeyId", '"accessKeyId": "do-not-print-me",'],
    ["secretAccessKey", "secretAccessKey : 'do-not-print-me',"],
    ["secretAccessKey", 'config.secretAccessKey = "do-not-print-me";'],
    ["privateKey", 'privateKey: "do-not-print-me",'],
    // The same credentials under the names the server repos and .env files use.
    ["PARSE_MASTER_KEY", 'PARSE_MASTER_KEY: "do-not-print-me",'],
    ["stagingMasterKey", 'stagingMasterKey: "do-not-print-me",'],
    ["parseMasterkey", 'parseMasterkey: "do-not-print-me",'],
    ["AWS_ACCESS_KEY_ID", 'AWS_ACCESS_KEY_ID: "do-not-print-me",'],
    ["AWS_SECRET_ACCESS_KEY", 'AWS_SECRET_ACCESS_KEY: "do-not-print-me",'],
    ["private_key", '"private_key": "do-not-print-me",'],
    ["secretKey", 'region: "us-east-1", secretKey: "do-not-print-me",'],
    ["AWS access key ID", `region: "${FAKE_AWS_KEY_ID}",`],
    ["AWS access key ID", `region: "${FAKE_AWS_SESSION_KEY_ID}",`],
    ["private key block", 'notes: "-----BEGIN RSA PRIVATE KEY-----",'],
    ["private key block", 'notes: "-----BEGIN EC PRIVATE KEY-----",'],
    ["private key block", 'notes: "-----BEGIN PRIVATE KEY-----",'],
  ])("rejects %s and says where, without printing the value", (name, line) => {
    const result = check(`${CLEAN}${line}\n`);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(name);
    expect(result.stderr).toContain(`line ${CLEAN.split("\n").length}`);
    expect(result.stdout + result.stderr).not.toContain("do-not-print-me");
    expect(result.stdout + result.stderr).not.toContain(FAKE_SUFFIX);
  });

  it("rejects a field that is present but empty, so nobody fills it in", () => {
    const result = check(`${CLEAN}secretAccessKey: "",\n`);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("secretAccessKey");
  });

  it("reports every problem, however far down the file", () => {
    const result = check(`parseMasterKey: "",\n${"\n".repeat(200)}secretAccessKey: "",\n`);

    expect(result.stderr).toContain("parseMasterKey (line 1)");
    expect(result.stderr).toContain("secretAccessKey (line 202)");
  });

  it("fails when the config file is missing", () => {
    const result = check();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("environment.js");
  });
});

// Every real caller passes no path, so the default has to be the app's own config.
describe("client config check with no path given", () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "client-config-root-"));
    fs.mkdirSync(path.join(root, "scripts"));
    fs.copyFileSync(SCRIPT, path.join(root, "scripts/check-client-config.js"));
    fs.writeFileSync(path.join(root, "environment-example.js"), CLEAN);
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const checkDefault = () => run([path.join(root, "scripts/check-client-config.js")]);

  it.each([
    ["accepts", CLEAN, 0],
    ["rejects", `${CLEAN}parseMasterKey: "x",\n`, 1],
  ])("%s the environment.js at the repo root", (_verb, contents, status) => {
    fs.writeFileSync(path.join(root, "environment.js"), contents);

    expect(checkDefault().status).toBe(status);
  });

  it("fails when the repo root has no environment.js", () => {
    expect(checkDefault().status).toBe(1);
  });

  // Gradle, Xcode, `expo run`, `expo start` and `eas update` all load this file.
  describe("metro.config.js", () => {
    beforeEach(() => {
      fs.copyFileSync(path.join(REPO_ROOT, "metro.config.js"), path.join(root, "metro.config.js"));
      const stub = path.join(root, "node_modules/expo/metro-config");
      fs.mkdirSync(stub, { recursive: true });
      fs.writeFileSync(
        path.join(stub, "index.js"),
        "exports.getDefaultConfig = () => ({ resolver: { assetExts: [], sourceExts: [] }, transformer: {} });"
      );
      const svg = path.join(root, "node_modules/react-native-svg-transformer");
      fs.mkdirSync(svg);
      fs.writeFileSync(path.join(svg, "index.js"), "");
    });

    const loadMetro = () => run(["-e", `require(${JSON.stringify(path.join(root, "metro.config.js"))})`]);

    it("loads with a clean config", () => {
      fs.writeFileSync(path.join(root, "environment.js"), CLEAN);
      const result = loadMetro();

      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
    });

    it("refuses to bundle a config that holds a server credential", () => {
      fs.writeFileSync(path.join(root, "environment.js"), `${CLEAN}parseMasterKey: "do-not-print-me",\n`);
      const result = loadMetro();

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("parseMasterKey (line");
      expect(result.stderr).not.toContain("do-not-print-me");
    });
  });
});

describe("every config this repo generates", () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "client-config-generated-"));
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const generated = fs.readdirSync(path.join(REPO_ROOT, ".github/workflows")).flatMap((name) =>
    [...read(`.github/workflows/${name}`).matchAll(/echo "(const selectedEnv[\s\S]*?)" >> environment\.js/g)].map(
      ([, config], index) => [`${name} #${index + 1}`, config]
    )
  );

  it("covers every workflow that writes one inline", () => {
    expect(generated.map(([name]) => name)).toEqual([
      "ci.yml #1",
      "ci.yml #2",
      "ci.yml #3",
      "lint.yml #1",
      "preview.yaml #1",
      "test-snapshot.yml #1",
      "test-unit.yml #1",
    ]);
  });

  it.each([["environment-example.js", read("environment-example.js")], ...generated])(
    "%s asks only for client-side values",
    (_name, config) => {
      const file = path.join(dir, "environment.js");
      fs.writeFileSync(file, config);
      const result = run([SCRIPT, file]);

      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
    }
  );
});

describe("release wiring", () => {
  // The whole step, so commenting it out, `|| true`, `if:` or another path all fail here.
  const STEP =
    / {6}- name: Check the app configuration\n {8}run: node scripts\/check-client-config\.js\n\n/;

  it("checks the config on EAS before any build", () => {
    const { scripts } = JSON.parse(read("package.json"));

    expect(scripts["check:client-config"]).toBe("node scripts/check-client-config.js");
    expect(scripts["eas-build-pre-install"]).toBe(scripts["check:client-config"]);
  });

  it.each([
    [".github/workflows/release-ios.yml", "run: yarn build-submit-ios"],
    [".github/workflows/preview.yaml", "command: eas update"],
  ])("%s checks the config after writing it and before publishing", (file, publish) => {
    const workflow = read(file);
    const checked = workflow.search(STEP);

    expect(checked).toBeGreaterThan(workflow.lastIndexOf("> environment.js"));
    expect(workflow.indexOf(publish)).toBeGreaterThan(checked);
  });
});

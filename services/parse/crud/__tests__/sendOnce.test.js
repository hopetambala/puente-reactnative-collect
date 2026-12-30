/* eslint-disable no-underscore-dangle, no-param-reassign -- the SDK names its own hook, and drives this fake by its properties */
/**
 * The Parse SDK sends a request again when no reply comes back, up to five
 * times. For a record being saved, the second copy can reach the server before
 * the first has finished, and both are stored.
 */
import {
  postObjectsToClass,
  postObjectsToClassWithRelation,
  uploadOfflineForms,
} from "@app/services/parse/crud";
import { Parse } from "parse/react-native";

jest.mock("@app/environment", () => ({ TEST_MODE: true }), { virtual: true });

const { CoreManager } = Parse;
const RESTController = CoreManager.getRESTController();
const realXHR = RESTController._getXHR();

let requests;
let respond;
class FakeXHR {
  constructor() { requests.push(this); }

  open() {} // eslint-disable-line class-methods-use-this

  setRequestHeader() {} // eslint-disable-line class-methods-use-this

  send() { respond(this); }

  upload = {};

  abort() { this.aborted = true; this.onabort(); }
}
const loseConnection = (xhr) =>
  setTimeout(() => { xhr.readyState = 4; xhr.status = 0; xhr.onreadystatechange(); }, 0);

beforeEach(() => {
  requests = [];
  respond = loseConnection;
  CoreManager.set("SERVER_URL", "http://parse.test/parse");
  CoreManager.set("APPLICATION_ID", "test");
  RESTController._setXHR(FakeXHR);
  jest.spyOn(CoreManager.getInstallationController(), "currentInstallationId").mockResolvedValue("iid");
  jest.spyOn(CoreManager.getUserController(), "currentUserAsync").mockResolvedValue(null);
});

afterEach(() => {
  RESTController._setXHR(realXHR);
  jest.restoreAllMocks();
});

describe.each([
  ["postObjectsToClass", postObjectsToClass],
  ["postObjectsToClassWithRelation", postObjectsToClassWithRelation],
  ["uploadOfflineForms", uploadOfflineForms],
])("%s", (name, send) => {
  it("goes out once when the connection drops, and leaves other requests alone", async () => {
    const usualAttempts = CoreManager.get("REQUEST_ATTEMPT_LIMIT");

    await expect(send({})).rejects.toMatchObject({ code: 100 });

    expect(requests).toHaveLength(1);
    expect(CoreManager.get("REQUEST_ATTEMPT_LIMIT")).toBe(usualAttempts);
  });

  it("is cut off once we stop waiting, so it cannot land beside a second copy", async () => {
    const sent = new Promise((resolve) => { respond = resolve; });
    const controller = new AbortController();

    const result = send({}, { signal: controller.signal }).catch(() => "stopped");
    await sent;
    controller.abort();

    expect(await result).toBe("stopped");
    expect(requests[0].aborted).toBe(true);
  });

  it("reports that it is still moving, so a slow upload is not taken for a dead one", async () => {
    const onProgress = jest.fn();
    respond = (xhr) => {
      xhr.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      loseConnection(xhr);
    };

    await expect(send({}, { onProgress })).rejects.toBeDefined();
    expect(onProgress).toHaveBeenCalled();
  });
});

it("two saves at once still restore the usual number of attempts", async () => {
  const usualAttempts = CoreManager.get("REQUEST_ATTEMPT_LIMIT");
  await Promise.allSettled([postObjectsToClass({}), uploadOfflineForms({})]);
  expect(requests).toHaveLength(2);
  expect(CoreManager.get("REQUEST_ATTEMPT_LIMIT")).toBe(usualAttempts);
});

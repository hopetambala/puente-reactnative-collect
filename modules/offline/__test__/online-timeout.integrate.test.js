/**
 * A save that can't be confirmed online is kept on the phone, and syncs once.
 *
 * Online saves wait 15 seconds for Parse. When the reply never comes (a slow
 * or dropped connection) the save threw and the form's work was lost, even
 * though the record had often landed. Now the phone gives every record a local
 * id before posting it online, and on a timeout or error it queues the same
 * record under that id. Cloud Code recognises the id when the queue syncs, so a
 * record that did land is not saved a second time.
 *
 * "Landed but no reply" is simulated by letting the real post reach the server
 * and then reporting a timeout, which is exactly what the surveyor sees.
 *
 * Runs against the mock Cloud Code by default. To run it against a cloudcode
 * checkout, set PUENTE_CLOUD_CODE to that checkout's cloud/main.js.
 */
import * as crud from "@app/services/parse/crud";
import hooks from "@app/test/hooks";
import { deleteData, getData } from "@modules/async-storage";
import {
  postAssetForm,
  postIdentificationForm,
  postSupplementaryForm,
} from "@modules/cached-resources";
import { postOfflineForms } from "@modules/offline/post";
import { fulfillWithTimeLimit } from "@modules/utils";
import { Parse } from "parse/react-native";

import checkOnlineStatus from "..";
import { createOfflineUserMockData } from "./utils";

hooks();

jest.mock("..", () => jest.fn());
jest.mock("@modules/utils", () => ({
  ...jest.requireActual("@modules/utils"),
  fulfillWithTimeLimit: jest.fn(),
}));

const realTimeLimit = jest.requireActual("@modules/utils").fulfillWithTimeLimit;
const landedButNoReply = async (timeLimit, task, failureValue) => {
  await task;
  return { timedOut: true, value: failureValue };
};

const QUEUES = [
  "offlineIDForms",
  "offlineSupForms",
  "offlineAssetIDForms",
  "offlineAssetSupForms",
  "offlineHouseholds",
];

const rows = (parseClass, field, value) =>
  new Parse.Query(parseClass).equalTo(field, value).find({ useMasterKey: true });

describe("an online save that can't be confirmed", () => {
  let user;

  beforeEach(async () => {
    await Promise.all(QUEUES.map((key) => deleteData(key)));
    checkOnlineStatus.mockResolvedValue(true);
    fulfillWithTimeLimit.mockImplementation(realTimeLimit);
    user = await createOfflineUserMockData();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("keeps a resident that landed without a reply, and syncs it once", async () => {
    const marker = `timeout-landed-${Date.now()}`;
    fulfillWithTimeLimit.mockImplementationOnce(landedButNoReply);

    const resident = await postIdentificationForm({
      parseClass: "SurveyData",
      parseUser: user.objectId,
      localObject: { fname: marker, lname: "Timeout" },
    });

    expect(resident.isOfflineLocal).toBe(true);
    expect(await getData("offlineIDForms")).toHaveLength(1);
    expect(await rows("SurveyData", "fname", marker)).toHaveLength(1);

    await postOfflineForms();

    expect(await rows("SurveyData", "fname", marker)).toHaveLength(1);
  }, 30000);

  it("keeps a resident whose post never reached the server, and syncs it", async () => {
    const marker = `timeout-lost-${Date.now()}`;
    jest
      .spyOn(crud, "postObjectsToClass")
      .mockRejectedValueOnce(new Error("Network request failed"));

    const resident = await postIdentificationForm({
      parseClass: "SurveyData",
      parseUser: user.objectId,
      localObject: { fname: marker, lname: "Lost" },
    });

    expect(resident.isOfflineLocal).toBe(true);
    expect(await rows("SurveyData", "fname", marker)).toHaveLength(0);

    await postOfflineForms();

    expect(await rows("SurveyData", "fname", marker)).toHaveLength(1);
  }, 30000);

  it("links forms filled for that resident to the one saved record", async () => {
    const marker = `timeout-family-${Date.now()}`;
    fulfillWithTimeLimit.mockImplementationOnce(landedButNoReply);

    const resident = await postIdentificationForm({
      parseClass: "SurveyData",
      parseUser: user.objectId,
      localObject: { fname: marker, lname: "Family" },
    });
    await postSupplementaryForm({
      parseClass: "FormResults",
      parseParentClass: "SurveyData",
      parseParentClassID: resident.objectId,
      parseUser: user.objectId,
      isOfflineLocal: resident.isOfflineLocal,
      localObject: { title: marker, fields: [{ title: "heartRate", answer: "70" }] },
    });

    await postOfflineForms();

    const [saved, ...extra] = await rows("SurveyData", "fname", marker);
    expect(extra).toHaveLength(0);
    const forms = await rows("FormResults", "title", marker);
    expect(forms).toHaveLength(1);
    expect(forms[0].get("client")?.id).toEqual(saved.id);
  }, 30000);

  it("keeps a form for a saved resident that landed without a reply, and syncs it once", async () => {
    const marker = `timeout-supplementary-${Date.now()}`;
    const parent = await postIdentificationForm({
      parseClass: "SurveyData",
      parseUser: user.objectId,
      localObject: { fname: `${marker}-parent`, lname: "Online" },
    });
    fulfillWithTimeLimit.mockImplementationOnce(landedButNoReply);

    const result = await postSupplementaryForm({
      parseClass: "FormResults",
      parseParentClass: "SurveyData",
      parseParentClassID: parent.objectId,
      parseUser: user.objectId,
      localObject: { title: marker, fields: [{ title: "heartRate", answer: "71" }] },
    });

    expect(result.isOfflineLocal).toBe(true);
    expect(await getData("offlineSupForms")).toHaveLength(1);

    await postOfflineForms();

    expect(await rows("FormResults", "title", marker)).toHaveLength(1);
  }, 30000);

  it("keeps an asset that landed without a reply, and syncs it once", async () => {
    const marker = `timeout-asset-${Date.now()}`;
    fulfillWithTimeLimit.mockImplementationOnce(landedButNoReply);

    const asset = await postAssetForm({
      parseClass: "Assets",
      parseUser: user.objectId,
      localObject: { name: marker },
    });

    expect(asset.isOfflineLocal).toBe(true);

    await postOfflineForms();

    expect(await rows("Assets", "name", marker)).toHaveLength(1);
  }, 30000);
});

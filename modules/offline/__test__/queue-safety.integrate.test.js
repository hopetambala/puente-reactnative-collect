/**
 * No record may be lost or detached between "saved on this phone" and Parse.
 *
 * Every sync here goes through handleUpload, the function behind the Retry
 * button, so the upload and the clean-up that follows it are tested together.
 *
 * Runs against the mock Cloud Code by default. To run it against a cloudcode
 * checkout, set PUENTE_CLOUD_CODE to that checkout's cloud/main.js.
 */
import * as crud from "@app/services/parse/crud";
import hooks from "@app/test/hooks";
import { handleUpload } from "@impacto-design-system/Extensions/Header/upload";
import { deleteData, getData, storeData } from "@modules/async-storage";
import {
  postHousehold,
  postIdentificationForm,
  postSupplementaryForm,
} from "@modules/cached-resources";
import { cleanupPostedOfflineForms, postOfflineForms } from "@modules/offline/post";
import { countQueuedForms } from "@modules/offline/queue";
import * as FileSystem from "expo-file-system";
import { Parse } from "parse/react-native";

import checkOnlineStatus from "..";
import { createOfflineUserMockData } from "./utils";

hooks();

jest.mock("..", () => jest.fn());

const QUEUES = [
  "offlineIDForms",
  "offlineSupForms",
  "offlineAssetIDForms",
  "offlineAssetSupForms",
  "offlineHouseholds",
];

const rows = (parseClass, field, value) =>
  new Parse.Query(parseClass).equalTo(field, value).find({ useMasterKey: true });

const pressRetry = async () => {
  const screen = { setSubmission: jest.fn(), resetFormCount: jest.fn() };
  await handleUpload({
    postOfflineForms,
    cleanupPostedOfflineForms,
    setIsSubmitting: jest.fn(),
    getQueuedFormCount: countQueuedForms,
    ...screen,
  });
  return screen;
};

const pinSchemaType = async (className, field, value) => {
  const obj = new Parse.Object(className);
  obj.set(field, value);
  await obj.save(null, { useMasterKey: true });
};

let user;
let marker;
const signal = (connected) => checkOnlineStatus.mockResolvedValue(connected);
const register = (localObject, extra = {}) =>
  postIdentificationForm({
    parseClass: "SurveyData",
    parseUser: user.objectId,
    localObject: { fname: marker, ...localObject },
    ...extra,
  });
const fillFormFor = (resident) =>
  postSupplementaryForm({
    parseClass: "FormResults",
    parseParentClass: "SurveyData",
    parseParentClassID: resident.objectId,
    parseUser: user.objectId,
    isOfflineLocal: resident.isOfflineLocal || false,
    localObject: { title: marker, fields: [{ title: "heartRate", answer: "70" }] },
  });

beforeEach(async () => {
  await Promise.all(QUEUES.map((key) => deleteData(key)));
  user = await createOfflineUserMockData();
  marker = `queue-${Date.now()}-${Math.random()}`;
  signal(true);
});

afterEach(() => jest.restoreAllMocks());

describe("a form stays attached to its resident", () => {
  it("when the resident was registered offline and is picked from search once online", async () => {
    signal(false);
    await register({ lname: "Search" });
    signal(true);
    // Search lists show the queued localObject, which carries no offline flag.
    const [{ localObject: pickedFromSearch }] = await getData("offlineIDForms");

    await fillFormFor(pickedFromSearch);
    await pressRetry();

    const [resident] = await rows("SurveyData", "fname", marker);
    const forms = await rows("FormResults", "title", marker);
    expect(forms).toHaveLength(1);
    expect(forms[0].get("client")?.id).toEqual(resident.id);
  }, 30000);

  it("when the resident is refused at first and saves on a later sync", async () => {
    await pinSchemaType("SurveyData", "queueSafetyAge", 1);
    signal(false);
    const resident = await register({ queueSafetyAge: "not a number" });
    await fillFormFor(resident);
    signal(true);

    await pressRetry();
    expect(await rows("SurveyData", "fname", marker)).toHaveLength(0);

    // Whatever stopped the resident is resolved before the next sync.
    const queue = await getData("offlineIDForms");
    queue[0].localObject.queueSafetyAge = 40;
    await storeData(queue, "offlineIDForms");
    await pressRetry();

    const [saved] = await rows("SurveyData", "fname", marker);
    const forms = await rows("FormResults", "title", marker);
    expect(forms).toHaveLength(1);
    expect(forms[0].get("client")?.id).toEqual(saved.id);
    expect(await countQueuedForms()).toBe(0);
  }, 30000);

  it("and a resident stays attached to a household created offline", async () => {
    signal(false);
    const [household] = (
      await postHousehold({ parseClass: "Household", localObject: { latitude: 0, longitude: 0 } })
    ).slice(-1);
    signal(true);

    await register({ householdId: household.localObject.objectId });
    await pressRetry();

    const [resident] = await rows("SurveyData", "fname", marker);
    const [saved] = await rows("Household", "objectIdOffline", household.localObject.objectId);
    expect(resident.get("householdClient")?.id).toEqual(saved.id);
  }, 30000);
});

describe("a household that is refused at first", () => {
  it("keeps its resident waiting, and both are linked on a later sync", async () => {
    await pinSchemaType("Household", "latitude", 1.5);
    signal(false);
    const [household] = (
      await postHousehold({ parseClass: "Household", localObject: { latitude: "not a number" } })
    ).slice(-1);
    await register({ householdId: household.localObject.objectId });
    signal(true);

    await pressRetry();
    expect(await rows("SurveyData", "fname", marker)).toHaveLength(1);
    expect(await countQueuedForms()).toBe(2);

    const queue = await getData("offlineHouseholds");
    queue[0].localObject.latitude = 18.5;
    await storeData(queue, "offlineHouseholds");
    await pressRetry();

    const [resident] = await rows("SurveyData", "fname", marker);
    const [saved] = await rows("Household", "objectIdOffline", household.localObject.objectId);
    expect(resident.get("householdClient")?.id).toEqual(saved.id);
    expect(await countQueuedForms()).toBe(0);
  }, 30000);
});

describe("pressing Retry twice", () => {
  it("sends every record once", async () => {
    signal(false);
    const resident = await register({ lname: "Once" });
    await fillFormFor(resident);
    signal(true);

    await Promise.all([pressRetry(), pressRetry()]);

    expect(await rows("SurveyData", "fname", marker)).toHaveLength(1);
    expect(await rows("FormResults", "title", marker)).toHaveLength(1);
    expect(await countQueuedForms()).toBe(0);
  }, 30000);
});

describe("a record saved while a sync is running", () => {
  const saveDuringSync = async (save) => {
    signal(false);
    await register({ lname: "Before" });
    signal(true);
    const upload = crud.uploadOfflineForms;
    jest.spyOn(crud, "uploadOfflineForms").mockImplementationOnce(async (forms) => {
      const result = await upload(forms);
      await save();
      return result;
    });
    const screen = await pressRetry();
    jest.restoreAllMocks();
    return screen;
  };

  it("is kept when the signal dropped, and uploads on the next sync", async () => {
    const { resetFormCount } = await saveDuringSync(async () => {
      signal(false);
      await register({ lname: "During" });
      signal(true);
    });

    expect(await countQueuedForms()).toBe(1);
    expect(resetFormCount).toHaveBeenLastCalledWith(1);

    await pressRetry();
    const saved = await rows("SurveyData", "fname", marker);
    expect(saved.map((row) => row.get("lname")).sort()).toEqual(["Before", "During"]);
    expect(await countQueuedForms()).toBe(0);
  }, 30000);

  it("is kept when its own online save failed", async () => {
    await saveDuringSync(async () => {
      jest
        .spyOn(crud, "postObjectsToClass")
        .mockRejectedValueOnce(new Error("Network request failed"));
      await register({ lname: "During" });
    });

    expect(await countQueuedForms()).toBe(1);
  }, 30000);
});

describe("records saved at the same moment", () => {
  it("are all queued", async () => {
    signal(false);
    await Promise.all(["A", "B", "C"].map((lname) => register({ lname })));

    expect(await getData("offlineIDForms")).toHaveLength(3);
  }, 30000);
});

describe("a photo taken offline", () => {
  const photo = `data:image/jpg;base64,${Buffer.alloc(1500000, 7).toString("base64")}`;

  beforeEach(() => FileSystem.mockFiles.clear());

  it("never makes a queue row too large for Android to read, and still uploads", async () => {
    signal(false);
    await register({ lname: "One" }, { photoFile: photo });
    await register({ lname: "Two" }, { photoFile: photo });

    // Android cannot read back a row over about 2 MB, which froze every queue.
    expect(JSON.stringify(await getData("offlineIDForms")).length).toBeLessThan(100000);

    signal(true);
    const send = jest.spyOn(crud, "uploadOfflineForms");
    await pressRetry();

    expect(send.mock.calls.flatMap(([forms]) => forms.residentForms).map((f) => f.photoFile))
      .toEqual([photo, photo]);
    expect(await rows("SurveyData", "fname", marker)).toHaveLength(2);
    expect(await countQueuedForms()).toBe(0);
    expect(FileSystem.mockFiles.size).toBe(0);
  }, 30000);
});

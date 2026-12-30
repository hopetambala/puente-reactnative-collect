import { uploadOfflineForms } from "@app/services/parse/crud";
import { deleteData, getData } from "@modules/async-storage";
import {
  postIdentificationForm,
  postSupplementaryForm,
} from "@modules/cached-resources";
import { cleanupPostedOfflineForms,postOfflineForms } from "@modules/offline/post";
import { addToQueue } from "@modules/offline/queue";

import checkOnlineStatus from "..";
import {
  createOfflineUserMockData,
  createResidentMockData,
  createSupplementaryFormMockData,
} from "./utils";

// Mock the crud services module
jest.mock("@app/services/parse/crud", () => ({
  uploadOfflineForms: jest.fn().mockResolvedValue({}),
}));

jest.mock("..", () => jest.fn());

jest.mock("@app/domains/DataCollection/Forms/utils", () =>
  jest.fn().mockResolvedValue("testUser")
);

const mockAsyncStorageStore = {};
jest.mock("@modules/async-storage", () => ({
  getData: jest.fn((key) => Promise.resolve(mockAsyncStorageStore[key] ?? null)),
  deleteData: jest.fn((key) => {
    delete mockAsyncStorageStore[key];
    return Promise.resolve();
  }),
  storeData: jest.fn((value, key) => {
    mockAsyncStorageStore[key] = value;
    return Promise.resolve(value);
  }),
}));

describe("postOfflineForms failure contract", () => {
  beforeEach(() => {
    getData.mockImplementation((key) => {
      if (key === "currentUser") {
        return Promise.resolve({ objectId: "u1", organization: "org1" });
      }
      return Promise.resolve(null);
    });
  });

  afterEach(() => {
    getData.mockImplementation((key) =>
      Promise.resolve(mockAsyncStorageStore[key] ?? null)
    );
  });

  it("should return status Error when uploadOfflineForms rejects", async () => {
    checkOnlineStatus.mockResolvedValue(true);
    uploadOfflineForms.mockRejectedValue(new Error("network failure"));

    const result = await postOfflineForms();

    expect(result.status).toBe("Error");
  });

  it("should return status Error when uploadOfflineForms returns error payload", async () => {
    checkOnlineStatus.mockResolvedValue(true);
    uploadOfflineForms.mockResolvedValue({ status: "Error" });

    const result = await postOfflineForms();

    expect(result.status).toBe("Error");
  });

  it("should return status Error when the server resolves with an error-shaped payload", async () => {
    // Cloud Code's Offline.upload catches save failures and RETURNS the error
    // instead of throwing; a serialized Error crosses Parse as {}. Treating
    // that as Success wipes the local queue — permanent field-data loss.
    checkOnlineStatus.mockResolvedValue(true);
    uploadOfflineForms.mockResolvedValue({});

    const result = await postOfflineForms();

    expect(result.status).toBe("Error");
  });

  it("should return status Error when the result is missing any upload category", async () => {
    checkOnlineStatus.mockResolvedValue(true);
    uploadOfflineForms.mockResolvedValue({
      residentForms: [],
      residentSupplementaryForms: [],
      // households / assetForms / assetSupplementaryForms missing
    });

    const result = await postOfflineForms();

    expect(result.status).toBe("Error");
  });
});

describe("postOfflineForms null user safety", () => {
  afterEach(() => {
    getData.mockImplementation((key) =>
      Promise.resolve(mockAsyncStorageStore[key] ?? null)
    );
  });

  it("should return status Error when currentUser is null", async () => {
    getData.mockImplementation(() => Promise.resolve(null));

    await expect(postOfflineForms()).resolves.toMatchObject({ status: "Error" });
  });

  it("should return { status: 'Offline' } (not a string) when not connected", async () => {
    checkOnlineStatus.mockResolvedValue(false);
    getData.mockImplementation((key) => {
      if (key === "currentUser") return Promise.resolve({ objectId: "u1", organization: "org1" });
      return Promise.resolve(null);
    });
    const result = await postOfflineForms();
    expect(typeof result).toBe("object");
    expect(result).toMatchObject({ status: "Offline" });
  });
});

describe("Testing full feature of offline posting", () => {
  test("Testing number of postOfflineForms", async () => {
    checkOnlineStatus.mockResolvedValue(false);

    const numberOfResidents = 3;
    const numberofSupplementaryFormsCollected = 40;

    const user = await createOfflineUserMockData();

    const residents = createResidentMockData(numberOfResidents, user.objectId);
    const resident1 = await postIdentificationForm(residents[0]);
    const resident2 = await postIdentificationForm(residents[1]);
    await postIdentificationForm(residents[2]); // Resident 3 won't have supplementary forms

    const supplementaryForms1 = createSupplementaryFormMockData(
      numberofSupplementaryFormsCollected / 2,
      resident1.objectId,
      user.objectId
    );
    const supplementaryForms2 = createSupplementaryFormMockData(
      numberofSupplementaryFormsCollected / 2,
      resident2.objectId,
      user.objectId
    );

    await supplementaryForms1.reduce(
      (p, form) => p.then(() => postSupplementaryForm(form)), // https://jrsinclair.com/articles/2019/how-to-run-async-js-in-parallel-or-sequential/
      Promise.resolve(null)
    );
    await supplementaryForms2.reduce(
      (p, form) => p.then(() => postSupplementaryForm(form)), // https://jrsinclair.com/articles/2019/how-to-run-async-js-in-parallel-or-sequential/
      Promise.resolve(null)
    );

    checkOnlineStatus.mockResolvedValue(true);

    const { offlineForms } = await postOfflineForms();

    expect(numberOfResidents + numberofSupplementaryFormsCollected).toEqual(
      offlineForms.residentForms.length +
        offlineForms.residentSupplementaryForms.length
    );
  });
});

describe("postOfflineForms online success path", () => {
  beforeEach(() => {
    uploadOfflineForms.mockClear();
    getData.mockImplementation((key) => {
      if (key === "currentUser") {
        return Promise.resolve({ objectId: "u1", organization: "org1" });
      }
      return Promise.resolve(null);
    });
  });

  afterEach(() => {
    getData.mockImplementation((key) =>
      Promise.resolve(mockAsyncStorageStore[key] ?? null)
    );
  });

  it("should call uploadOfflineForms and return status Success when device is online from the start", async () => {
    checkOnlineStatus.mockResolvedValue(true);
    // Mirror the real cloud function's success shape: all five categories,
    // no status field of its own.
    uploadOfflineForms.mockResolvedValue({
      residentForms: [],
      residentSupplementaryForms: [],
      households: [],
      assetForms: [],
      assetSupplementaryForms: [],
    });

    const result = await postOfflineForms();

    expect(result.status).toBe("Success");
    expect(uploadOfflineForms).toHaveBeenCalledTimes(1);
  });
});

describe("cleanupPostedOfflineForms", () => {
  const queued = (objectId, extra = {}) => ({ localObject: { objectId }, ...extra });

  beforeEach(() => {
    Object.keys(mockAsyncStorageStore).forEach((key) => delete mockAsyncStorageStore[key]);
    deleteData.mockClear();
  });

  it("clears the other queues even if one cannot be cleared", async () => {
    const offlineForms = {
      households: [queued("Household-1")],
      residentForms: [queued("PatientID-1")],
      residentSupplementaryForms: [queued("SupID-1")],
    };
    mockAsyncStorageStore.offlineHouseholds = offlineForms.households;
    mockAsyncStorageStore.offlineIDForms = offlineForms.residentForms;
    mockAsyncStorageStore.offlineSupForms = offlineForms.residentSupplementaryForms;
    deleteData.mockRejectedValueOnce(new Error("removeItem failed"));

    await cleanupPostedOfflineForms(
      { households: [{}], residentForms: [{}], residentSupplementaryForms: [{}] },
      [],
      offlineForms
    );

    expect(mockAsyncStorageStore.offlineHouseholds).toHaveLength(1);
    expect(mockAsyncStorageStore.offlineIDForms).toBeUndefined();
    expect(mockAsyncStorageStore.offlineSupForms).toBeUndefined();
  });

  it("removes nothing when the server names nothing it saved", async () => {
    mockAsyncStorageStore.offlineIDForms = [queued("PatientID-1")];

    await cleanupPostedOfflineForms({ residentForms: [] }, [], {
      residentForms: [queued("PatientID-1")],
    });

    expect(mockAsyncStorageStore.offlineIDForms).toHaveLength(1);
  });
});

describe("syncing around trouble", () => {
  const saveAll = async (forms) =>
    Object.fromEntries(
      ["households", "residentForms", "assetForms", "residentSupplementaryForms", "assetSupplementaryForms"]
        .map((key) => [key, (forms[key] ?? []).map((f) => ({ objectIdOffline: f.localObject.objectId }))])
    );

  beforeEach(() => {
    uploadOfflineForms.mockReset();
    checkOnlineStatus.mockResolvedValue(true);
    Object.keys(mockAsyncStorageStore).forEach((key) => delete mockAsyncStorageStore[key]);
    mockAsyncStorageStore.currentUser = { objectId: "u1", organization: "org1" };
    mockAsyncStorageStore.offlineSupForms = [{ localObject: { objectId: "SupID-1" } }];
  });

  afterEach(() => {
    jest.useRealTimers();
    getData.mockImplementation((key) => Promise.resolve(mockAsyncStorageStore[key] ?? null));
  });

  it("still uploads the other queues when one cannot be read", async () => {
    uploadOfflineForms.mockImplementation(saveAll);
    getData.mockImplementation(async (key) => {
      if (key === "offlineIDForms") throw new Error("Row too big to fit into CursorWindow");
      return mockAsyncStorageStore[key] ?? null;
    });

    const { status, uploadedForms, failures, offlineForms } = await postOfflineForms();
    const removed = await cleanupPostedOfflineForms(uploadedForms, failures, offlineForms);

    expect(status).toBe("Success");
    expect(removed).toBe(1);
    expect(mockAsyncStorageStore.offlineSupForms).toBeUndefined();
  });

  it("holds a form while its resident might be in a queue that cannot be read", async () => {
    mockAsyncStorageStore.offlineSupForms[0].parseParentClassID = "PatientID-1";
    uploadOfflineForms.mockImplementation(saveAll);
    getData.mockImplementation(async (key) => {
      if (key === "offlineIDForms") throw new Error("Row too big to fit into CursorWindow");
      return mockAsyncStorageStore[key] ?? null;
    });

    const { uploadedForms, failures, offlineForms } = await postOfflineForms();
    expect(await cleanupPostedOfflineForms(uploadedForms, failures, offlineForms)).toBe(0);
    expect(mockAsyncStorageStore.offlineSupForms).toHaveLength(1);
  });

  it("gives up on an upload that never answers, so Retry works again", async () => {
    uploadOfflineForms.mockReturnValue(new Promise(() => {}));
    jest.useFakeTimers();

    const sync = postOfflineForms();
    await jest.advanceTimersByTimeAsync(10 * 60 * 1000);

    expect((await sync).status).toBe("Error");
    // Left running, it could still land next to the copy Retry sends.
    expect(uploadOfflineForms.mock.calls[0][1].signal.aborted).toBe(true);
  });

  // Cut off at a fixed time, a big batch on a weak link would start over on every Retry.
  it("lets a slow upload finish for as long as it keeps moving", async () => {
    mockAsyncStorageStore.offlineIDForms = [{ localObject: { objectId: "PatientID-1" } }];
    jest.useFakeTimers();
    uploadOfflineForms.mockImplementation(async (forms, { onProgress }) => {
      for (let minute = 0; minute < 20; minute += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 60 * 1000); }); // eslint-disable-line no-await-in-loop
        onProgress();
      }
      return saveAll(forms);
    });

    const sync = postOfflineForms();
    await jest.advanceTimersByTimeAsync(21 * 60 * 1000);

    expect((await sync).status).not.toBe("Error");
    expect(uploadOfflineForms.mock.calls[0][1].signal.aborted).toBe(false);
  });

  it("removes a form queued before local ids existed, though its photo moved meanwhile", async () => {
    mockAsyncStorageStore.offlineSupForms = [{ photoFile: "p".repeat(30000), localObject: { note: "old" } }];
    uploadOfflineForms.mockImplementation(async (forms) => {
      await addToQueue("offlineSupForms", { localObject: { objectId: "SupID-new" } });
      return saveAll(forms);
    });

    const { uploadedForms, failures, offlineForms } = await postOfflineForms();
    await cleanupPostedOfflineForms(uploadedForms, failures, offlineForms);

    expect(mockAsyncStorageStore.offlineSupForms.map((r) => r.localObject.objectId)).toEqual(["SupID-new"]);
  });

  it("keeps such a form while its resident is still waiting", async () => {
    mockAsyncStorageStore.offlineIDForms = [{ localObject: { objectId: "PatientID-1" } }];
    mockAsyncStorageStore.offlineSupForms = [{ parseParentClassID: "PatientID-1", localObject: { note: "old" } }];
    uploadOfflineForms.mockImplementation(async (forms) => ({
      status: "PartialFailure",
      saved: { ...(await saveAll(forms)), residentForms: [] },
      failures: [{ category: "residentForms", offlineId: "PatientID-1", message: "refused" }],
    }));

    const { uploadedForms, failures, offlineForms } = await postOfflineForms();
    await cleanupPostedOfflineForms(uploadedForms.saved, failures, offlineForms);

    expect(mockAsyncStorageStore.offlineSupForms).toHaveLength(1);
  });
});

describe("a queue too large for one request", () => {
  const nothing = {
    residentForms: [],
    residentSupplementaryForms: [],
    households: [],
    assetForms: [],
    assetSupplementaryForms: [],
  };
  const big = (objectId) => ({ localObject: { objectId, note: "x".repeat(5000000) } });
  const echo = async (forms) => ({
    ...nothing,
    residentForms: forms.residentForms.map((form) => ({
      objectIdOffline: form.localObject.objectId,
    })),
  });
  const sentIds = () =>
    uploadOfflineForms.mock.calls.map(([forms]) =>
      forms.residentForms.map((form) => form.localObject.objectId)
    );

  beforeEach(() => {
    uploadOfflineForms.mockReset();
    checkOnlineStatus.mockResolvedValue(true);
    Object.keys(mockAsyncStorageStore).forEach((key) => delete mockAsyncStorageStore[key]);
    mockAsyncStorageStore.currentUser = { objectId: "u1", organization: "org1" };
    mockAsyncStorageStore.offlineIDForms = ["1", "2", "3"].map((n) => big(`PatientID-${n}`));
  });

  it("goes up in several requests that together carry every record once", async () => {
    uploadOfflineForms.mockImplementation(echo);

    const result = await postOfflineForms();

    expect(sentIds()).toEqual([["PatientID-1"], ["PatientID-2"], ["PatientID-3"]]);
    expect(result.status).toBe("Success");
    expect(result.uploadedForms.residentForms).toHaveLength(3);
  });

  it("does not let one refused request block the others", async () => {
    uploadOfflineForms
      .mockRejectedValueOnce(Object.assign(new Error("413 too large"), { code: 107 }))
      .mockImplementation(echo);

    const result = await postOfflineForms();
    await cleanupPostedOfflineForms(
      result.uploadedForms.saved,
      result.failures,
      result.offlineForms
    );

    expect(result.status).toBe("PartialFailure");
    expect(mockAsyncStorageStore.offlineIDForms.map((form) => form.localObject.objectId))
      .toEqual(["PatientID-1"]);
  });

  it("stops when the connection is lost, keeping what was not sent", async () => {
    uploadOfflineForms
      .mockImplementationOnce(echo)
      .mockRejectedValueOnce(Object.assign(new Error("connection failed"), { code: 100 }));

    const result = await postOfflineForms();

    expect(uploadOfflineForms).toHaveBeenCalledTimes(2);
    expect(result.status).toBe("PartialFailure");
    expect(result.failures.map((failure) => failure.offlineId)).toEqual([
      "PatientID-2",
      "PatientID-3",
    ]);
  });

  it("throws an expired session, so the screen can ask for a new sign-in", async () => {
    uploadOfflineForms.mockRejectedValue(
      Object.assign(new Error("Invalid session token"), { code: 209 })
    );

    await expect(postOfflineForms()).rejects.toMatchObject({ code: 209 });
    expect(uploadOfflineForms).toHaveBeenCalledTimes(1);
  });
});

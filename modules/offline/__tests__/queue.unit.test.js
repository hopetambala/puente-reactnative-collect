import {
  addToQueue,
  countQueuedForms,
  describeQueuedForms,
  giveOldRecordsAnId,
  readQueue,
  removeFromQueue,
  removeQueuedForm,
} from "@modules/offline/queue";

jest.mock("@modules/async-storage", () => ({
  deleteData: jest.fn().mockResolvedValue(undefined),
  getData: jest.fn(),
  storeData: jest.fn().mockResolvedValue(undefined),
}));

const { deleteData, getData, storeData } = require("@modules/async-storage");

const idForm = (fname, lname) => ({
  parseClass: "SurveyData",
  localObject: { fname, lname, objectId: `PatientID-${fname}` },
  isOfflineLocal: true,
});

const supForm = (parseClass, extra = {}) => ({
  parseClass,
  parseParentClassID: "abc123",
  localObject: { ...extra },
});

describe("describeQueuedForms", () => {
  // The Offline Sync screen could only say HOW MANY forms were queued. When one
  // record is rejected by the server the whole batch stops syncing, and a
  // surveyor had no way to see what was stuck, let alone act on it.
  it("returns one entry per queued record, addressable by key and index", () => {
    const entries = describeQueuedForms({
      offlineIDForms: [idForm("Link", "Test")],
      offlineSupForms: [supForm("Vitals"), supForm("Vitals")],
    });

    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ storageKey: "offlineIDForms", index: 0 });
    expect(entries[2]).toMatchObject({ storageKey: "offlineSupForms", index: 1 });
  });

  it("names an identification record after the resident it describes", () => {
    const [entry] = describeQueuedForms({
      offlineIDForms: [idForm("Link", "Test")],
    });

    expect(entry.formNameKey).toBe("puenteForms.ResidentID");
    expect(entry.personName).toBe("Link Test");
  });

  it("maps a supplementary parse class to its form name", () => {
    const entries = describeQueuedForms({
      offlineSupForms: [
        supForm("HistoryEnvironmentalHealth"),
        supForm("EvaluationMedical"),
        supForm("Vitals"),
      ],
    });

    expect(entries.map((e) => e.formNameKey)).toEqual([
      "puenteForms.EnvironmentalHealth",
      "puenteForms.MedicalEvaluation",
      "puenteForms.Vitals",
    ]);
  });

  // A custom form is FormResults for every one of them, so the class name says
  // nothing. The title the surveyor actually chose is in the payload.
  it("uses the custom form's own title when the class cannot distinguish it", () => {
    const [entry] = describeQueuedForms({
      offlineSupForms: [supForm("FormResults", { title: "Water Access Survey" })],
    });

    expect(entry.customTitle).toBe("Water Access Survey");
  });

  it("survives a queue key that is absent or null", () => {
    expect(describeQueuedForms({ offlineIDForms: null })).toEqual([]);
    expect(describeQueuedForms({})).toEqual([]);
  });
});

describe("removeQueuedForm", () => {
  beforeEach(() => jest.clearAllMocks());

  // Discarding is the only way to unblock a queue the server keeps refusing.
  // It must take exactly one record with it.
  it("removes only the named record and leaves the rest queued", async () => {
    const keep1 = supForm("Vitals", { note: "keep1", objectId: "SupID-1" });
    const drop = supForm("Vitals", { note: "drop", objectId: "SupID-2" });
    const keep2 = supForm("Vitals", { note: "keep2", objectId: "SupID-3" });
    getData.mockResolvedValue([keep1, drop, keep2]);

    await removeQueuedForm("offlineSupForms", "SupID-2");

    expect(storeData).toHaveBeenCalledWith([keep1, keep2], "offlineSupForms");
  });

  // A sync can finish while the confirmation is open. The queue shifts, and the
  // position that was listed now belongs to somebody else's record.
  it("never discards a different record after a sync has shifted the queue", async () => {
    const listed = [supForm("Vitals", { objectId: "SupID-1" }), supForm("Vitals", { objectId: "SupID-2" })];
    const [first] = describeQueuedForms({ offlineSupForms: listed });
    getData.mockResolvedValue([listed[1]]);

    await removeQueuedForm(first.storageKey, first.queuedId);

    expect(storeData).not.toHaveBeenCalled();
    expect(deleteData).not.toHaveBeenCalled();
  });

  it("can still discard a record queued before local ids existed", async () => {
    const old = supForm("Vitals", { note: "old" });
    const other = supForm("Vitals", { note: "other" });
    const [entry] = describeQueuedForms({ offlineSupForms: [old, other] });
    getData.mockResolvedValue([old, other]);

    await removeQueuedForm(entry.storageKey, entry.queuedId);

    expect(storeData).toHaveBeenCalledWith([other], "offlineSupForms");
  });

  // Refuses a key that is not a queue, so a caller cannot delete the resident
  // cache by passing the wrong string.
  it("refuses a storage key that is not an offline queue", async () => {
    await expect(removeQueuedForm("residentData", "x")).rejects.toThrow();
    expect(storeData).not.toHaveBeenCalled();
  });
});

const useStore = (initial, unreadable = []) => {
  const store = { ...initial };
  jest.clearAllMocks();
  getData.mockImplementation(async (key) => {
    if (unreadable.includes(key)) throw new Error("Row too big to fit into CursorWindow");
    return store[key] ?? null;
  });
  storeData.mockImplementation(async (value, key) => { store[key] = value; });
  deleteData.mockImplementation(async (key) => { delete store[key]; });
  return store;
};

// A form whose resident was thrown away would still upload, and then belong to
// nobody: nothing could ever connect it again.
describe("discarding a resident who has forms waiting", () => {
  const formFor = (parent, objectId) => ({ ...supForm("Vitals", { objectId }), parseParentClassID: parent });

  it("says how many forms go with them, and discards those and no others", async () => {
    const store = useStore({
      offlineIDForms: [idForm("Ana", "A"), idForm("Luz", "L")],
      offlineSupForms: [
        formFor("PatientID-Ana", "SupID-1"),
        formFor("PatientID-Luz", "SupID-2"),
        formFor("PatientID-Ana", "SupID-3"),
      ],
    });
    const [ana, luz] = describeQueuedForms(store);
    expect(ana.attachedForms).toBe(2);
    expect(luz.attachedForms).toBe(1);

    await removeQueuedForm(ana.storageKey, ana.queuedId);

    expect(store.offlineIDForms.map((r) => r.localObject.fname)).toEqual(["Luz"]);
    expect(store.offlineSupForms.map((r) => r.localObject.objectId)).toEqual(["SupID-2"]);
  });

  // The confirmation can still be open when a sync saves the resident but not
  // their form. That form is now the only copy of it, and has a home to go to.
  it("discards nothing if the resident has reached the server meanwhile", async () => {
    const listed = { offlineIDForms: [idForm("Ana", "A")], offlineSupForms: [formFor("PatientID-Ana", "SupID-1")] };
    const [ana] = describeQueuedForms(listed);
    const store = useStore({ offlineSupForms: listed.offlineSupForms });

    await removeQueuedForm(ana.storageKey, ana.queuedId);

    expect(store.offlineSupForms).toHaveLength(1);
  });
});

// Without an id of its own a record can only be recognised by its contents,
// and those change when its photo moves to a file.
describe("records queued before local ids existed", () => {
  it("are given one that stays with them, and nothing else about them changes", async () => {
    const stamped = supForm("Vitals", { objectId: "SupID-1" });
    const store = useStore({ offlineSupForms: [supForm("Vitals", { note: "old" }), stamped] });

    await giveOldRecordsAnId();
    const [old, other] = store.offlineSupForms;
    expect(old).toEqual(supForm("Vitals", { note: "old", objectId: expect.stringMatching(/^SupID-/) }));
    expect(other).toEqual(stamped);

    storeData.mockClear();
    await giveOldRecordsAnId();
    expect(storeData).not.toHaveBeenCalled();
  });

  it("do not stop a sync if the phone cannot store the id", async () => {
    useStore({ offlineSupForms: [supForm("Vitals")] });
    storeData.mockRejectedValueOnce(new Error("disk full"));

    await expect(giveOldRecordsAnId()).resolves.toBeUndefined();
  });
});

describe("a household waiting to sync", () => {
  it("is counted, listed and can be discarded, or it could never leave the phone", async () => {
    const store = useStore({
      offlineHouseholds: [{ parseClass: "Household", localObject: { objectId: "Household-1" } }],
    });

    expect(await countQueuedForms()).toBe(1);
    const [entry] = describeQueuedForms(store);
    expect(entry.formNameKey).toBe("householdManager.household");
    await removeQueuedForm(entry.storageKey, entry.queuedId);
    expect(await countQueuedForms()).toBe(0);
  });

  it("says how many residents would be left without it, and keeps them", async () => {
    const resident = idForm("Ana", "A");
    resident.localObject.householdId = "Household-1";
    const store = useStore({
      offlineIDForms: [resident, idForm("Luz", "L")],
      offlineHouseholds: [{ parseClass: "Household", localObject: { objectId: "Household-1" } }],
    });
    const household = describeQueuedForms(store).pop();
    expect(household.householdMembers).toBe(1);

    await removeQueuedForm(household.storageKey, household.queuedId);
    expect(store.offlineIDForms).toHaveLength(2);
  });

  // Someone linked to a resident of this household has a household record of
  // their own that points at it. Removed too, they would lose their household.
  it("leaves alone the household record of somebody linked to it", async () => {
    const household = (objectId, parent) => ({
      parseClass: "Household", parseParentClassID: parent, localObject: { objectId },
    });
    const store = useStore({
      offlineHouseholds: [household("Household-1"), household("Household-2", "Household-1")],
    });
    const [first] = describeQueuedForms(store);
    expect(first.attachedForms).toBe(0);

    await removeQueuedForm(first.storageKey, first.queuedId);
    expect(store.offlineHouseholds.map((r) => r.localObject.objectId)).toEqual(["Household-2"]);
  });
});

// Android can refuse to read a queue that an earlier build let grow too large.
describe("a queue the phone cannot read", () => {
  it("does not hide the others, and is reported", async () => {
    useStore({ offlineSupForms: [supForm("Vitals")] }, ["offlineIDForms"]);

    expect(await countQueuedForms()).toBe(1);
    expect((await readQueue("offlineIDForms")).unreadable).toBe(true);
    expect((await readQueue("offlineSupForms")).unreadable).toBe(false);
  });

  it("is never overwritten, and new records are still saved, read and removed", async () => {
    const store = useStore({}, ["offlineIDForms"]);

    await addToQueue("offlineIDForms", idForm("Ana", "A"));
    await addToQueue("offlineIDForms", idForm("Luz", "L"));

    expect(store.offlineIDForms).toBeUndefined();
    const { records, unreadable } = await readQueue("offlineIDForms");
    expect(records.map((r) => r.localObject.fname)).toEqual(["Ana", "Luz"]);
    expect(unreadable).toBe(true);

    await removeFromQueue("offlineIDForms", () => true);
    expect((await readQueue("offlineIDForms")).records).toEqual([]);
    expect(deleteData).not.toHaveBeenCalledWith("offlineIDForms");
  });
});

describe("photos an earlier build left inside a queue", () => {
  it("move into files the next time something is saved", async () => {
    const store = useStore({ offlineIDForms: [{ ...idForm("Ana", "A"), photoFile: "p".repeat(900000) }] });

    await addToQueue("offlineIDForms", idForm("Luz", "L"));

    expect(store.offlineIDForms).toHaveLength(2);
    expect(JSON.stringify(store.offlineIDForms).length).toBeLessThan(2000);
  });
});

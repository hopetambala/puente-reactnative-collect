import { deleteData, getData, storeData } from "@modules/async-storage";
import { generateRandomID } from "@modules/utils";

import { deleteAttachments, storeAttachments } from "./attachments";

// The AsyncStorage keys that hold work which has not reached the server.
// Anything else — residentData above all — is a CACHE, and deleting it is a
// different, recoverable act. removeQueuedForm refuses keys outside this list
// so a caller cannot wipe the resident cache by passing the wrong string.
const QUEUE_KEYS = [
  "offlineIDForms",
  "offlineSupForms",
  "offlineAssetIDForms",
  "offlineAssetSupForms",
  "offlineHouseholds",
];

// parseClass is what the payload actually carries; puenteForms.* is what the
// gallery already calls these forms, so a queued record is named the same way
// the surveyor first met it. FormResults is deliberately absent: every custom
// form shares that class, so the class says nothing and the title carries it.
const FORM_NAME_BY_CLASS = {
  SurveyData: "puenteForms.ResidentID",
  HistoryEnvironmentalHealth: "puenteForms.EnvironmentalHealth",
  EvaluationMedical: "puenteForms.MedicalEvaluation",
  Vitals: "puenteForms.Vitals",
  Household: "householdManager.household",
};

// Every change to a queue reads the whole array and writes it back, so two at
// once would drop whichever wrote first. They run one at a time instead.
let lastChange = Promise.resolve();
const inTurn = (change) => {
  const result = lastChange.then(change);
  lastChange = result.catch(() => {});
  return result;
};

// How a phone-made id starts, so it can be told from a server's (isLocalId).
const ID_PREFIX = {
  offlineIDForms: "PatientID",
  offlineSupForms: "SupID",
  offlineAssetIDForms: "AssetID",
  offlineAssetSupForms: "SupID",
  offlineHouseholds: "Household",
};

/** The id a queued record is recognised by, even if it predates local ids. */
const queuedIdOf = (record) =>
  record?.localObject?.objectId ?? JSON.stringify(record);

/** Whether an id was made on a phone, so the server may not know it yet. */
const isLocalId = (id) => /^(PatientID|AssetID|Household)-/.test(String(id ?? ""));

// An earlier build kept photos inside the queue, which can leave Android with a
// row it refuses to read back. That row is never overwritten: it still holds
// the records. New ones go to a second row beside it, so work can continue.
const rowsOf = (storageKey) => [storageKey, `${storageKey}Next`];

const readRow = async (row) => {
  try {
    return { row, records: (await getData(row)) ?? [], unreadable: false };
  } catch (error) {
    console.error("offline queue could not be read:", row, error); // eslint-disable-line no-console
    return { row, records: [], unreadable: true };
  }
};

/** A queue's records, and whether the phone failed to read some of them. */
const readQueue = async (storageKey) => {
  const rows = await Promise.all(rowsOf(storageKey).map(readRow));
  return {
    records: rows.flatMap(({ records }) => records),
    unreadable: rows.some(({ unreadable }) => unreadable),
  };
};

/** Every queue by its key, and whether any of them could not be read. */
const readAllQueues = async () => {
  const read = await Promise.all(QUEUE_KEYS.map(readQueue));
  return {
    queues: Object.fromEntries(QUEUE_KEYS.map((key, i) => [key, read[i].records])),
    unreadable: read.some(({ unreadable }) => unreadable),
  };
};

/** Add one record to a queue. Resolves to that queue's records, newest last. */
const addToQueue = (storageKey, record) =>
  inTurn(async () => {
    const rows = await Promise.all(rowsOf(storageKey).map(readRow));
    const target = rows.find(({ unreadable }) => !unreadable);
    if (!target) throw new Error(`${storageKey} cannot be read, so nothing can be added to it`);

    const before = JSON.stringify(target.records);
    const next = [];
    try {
      // Older entries too: this is what shrinks a queue an earlier build filled
      // with photos before it grows past what Android can read.
      [...target.records, record].forEach((entry) => next.push(storeAttachments(entry)));
      await storeData(next, target.row);
      return next;
    } catch (error) {
      deleteAttachments(next, (name) => !before.includes(name));
      throw error;
    }
  });

/**
 * Give records queued before local ids existed an id of their own. Known only
 * by their contents, they would stop being recognised when a photo moves to a
 * file, and the server could not tell a second copy from a new record.
 */
const giveOldRecordsAnId = () =>
  inTurn(async () => {
    const stampRow = async (storageKey, row) => {
      const { records } = await readRow(row);
      if (records.every((record) => record?.localObject?.objectId)) return;
      const stamped = records.map((record) => {
        if (record?.localObject?.objectId) return record;
        const objectId = `${ID_PREFIX[storageKey]}-${generateRandomID()}`;
        return { ...record, localObject: { ...record?.localObject, objectId } };
      });
      await storeData(stamped, row);
    };
    await Promise.all(
      QUEUE_KEYS.flatMap((key) =>
        rowsOf(key).map((row) =>
          // They can still sync without one.
          stampRow(key, row).catch((error) =>
            console.error("offline queue ids could not be stored:", row, error) // eslint-disable-line no-console
          )
        )
      )
    );
  });

const removeRecords = async (storageKey, isDone) => {
  const rows = await Promise.all(rowsOf(storageKey).map(readRow));
  const removed = await Promise.all(
    rows.map(async ({ row, records }) => {
      const done = records.filter(isDone);
      if (done.length === 0) return 0;
      if (done.length === records.length) await deleteData(row);
      else await storeData(records.filter((record) => !done.includes(record)), row);
      deleteAttachments(done);
      return done.length;
    })
  );
  return removed.reduce((total, count) => total + count, 0);
};

/**
 * Remove the records `isDone` picks out; anything else, however new, stays.
 * Resolves to how many were removed.
 */
const removeFromQueue = (storageKey, isDone) =>
  inTurn(() => removeRecords(storageKey, isDone));

// The forms filled for a record. A household that points at another one is not
// among them: it belongs to a resident of its own, who is staying.
const FORM_QUEUES = QUEUE_KEYS.filter((key) => key !== "offlineHouseholds");
const isFormFor = (parentId) => (record) =>
  isLocalId(parentId) && record?.parseParentClassID === parentId;

/** How many records are waiting right now, read from the phone. */
const countQueuedForms = async () =>
  Object.values((await readAllQueues()).queues).reduce(
    (total, records) => total + records.length,
    0
  );

const personNameOf = (localObject) =>
  `${localObject?.fname ?? ""} ${localObject?.lname ?? ""}`.trim();

// Returns i18n KEYS rather than translated strings, so this stays pure and
// testable and the screen owns presentation.
const describeQueuedForms = (queues = {}) =>
  QUEUE_KEYS.flatMap((storageKey) =>
    (queues?.[storageKey] ?? []).map((record, index) => ({
      storageKey,
      index,
      queuedId: queuedIdOf(record),
      formNameKey: FORM_NAME_BY_CLASS[record?.parseClass] ?? null,
      customTitle: record?.localObject?.title ?? null,
      personName: personNameOf(record?.localObject),
      attachedForms: FORM_QUEUES.flatMap((key) => queues[key] ?? [])
        .filter(isFormFor(queuedIdOf(record))).length,
      householdMembers:
        storageKey === "offlineHouseholds"
          ? (queues.offlineIDForms ?? []).filter(
            (resident) => resident?.localObject?.householdId === queuedIdOf(record)
          ).length
          : 0,
    }))
  );

/**
 * Drop one record from a queue, along with the forms filled for it: uploaded
 * without their resident, they would belong to nobody. Residents of a discarded
 * household are kept: they are whole records without it.
 *
 * This is the only way out for a record the server keeps refusing. It is
 * destructive and unrecoverable — callers must confirm first, naming what is
 * being discarded (describeQueuedForms counts what depends on it).
 *
 * Finds the record by the id it was listed with. Its position is not enough: a
 * sync that finishes while the confirmation is open shifts the queue, and the
 * same position would then name somebody else's record. No-ops if it is gone:
 * forms still waiting for a resident the server now has must not be discarded.
 */
const removeQueuedForm = async (storageKey, queuedId) => {
  if (!QUEUE_KEYS.includes(storageKey)) {
    throw new Error(`removeQueuedForm: ${storageKey} is not an offline queue`);
  }
  await inTurn(async () => {
    const { records } = await readQueue(storageKey);
    if (!records.some((record) => queuedIdOf(record) === queuedId)) return;
    await Promise.all(FORM_QUEUES.map((key) => removeRecords(key, isFormFor(queuedId))));
    let found = false;
    await removeRecords(storageKey, (record) => {
      if (found || queuedIdOf(record) !== queuedId) return false;
      found = true;
      return true;
    });
  });
};

export {
  addToQueue,
  countQueuedForms,
  describeQueuedForms,
  giveOldRecordsAnId,
  isLocalId,
  QUEUE_KEYS,
  queuedIdOf,
  readAllQueues,
  readQueue,
  removeFromQueue,
  removeQueuedForm,
};

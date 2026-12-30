import surveyingUserFailsafe from "@app/domains/DataCollection/Forms/utils";
import { uploadOfflineForms } from "@app/services/parse/crud";
import { getData } from "@modules/async-storage";
import {
  giveOldRecordsAnId,
  isLocalId,
  queuedIdOf,
  readQueue,
  removeFromQueue,
} from "@modules/offline/queue";
import { loadAttachments, uploadSizeOf } from "@modules/offline/queue/attachments";
import { fulfillUnlessIdle, isEmpty } from "@modules/utils";
import { Platform } from "react-native";

import checkOnlineStatus from "..";

// Which queue each upload category is drained from, in the order the server
// saves them: whatever a record belongs to goes up before the record itself.
const CATEGORY_QUEUE_KEYS = {
  households: "offlineHouseholds",
  residentForms: "offlineIDForms",
  assetForms: "offlineAssetIDForms",
  residentSupplementaryForms: "offlineSupForms",
  assetSupplementaryForms: "offlineAssetSupForms",
};
const CATEGORIES = Object.keys(CATEGORY_QUEUE_KEYS);

// What a record belongs to, and the category that waits in.
const PARENT_CATEGORY = {
  residentForms: "households",
  residentSupplementaryForms: "residentForms",
  assetSupplementaryForms: "assetForms",
};
const parentIdOf = (category, record) =>
  category === "residentForms" ? record?.localObject?.householdId : record?.parseParentClassID;

// The server refuses a request over 20 MB, and photos count towards it. Past
// this size the queue goes up in several requests, so it can never grow into
// one that is always refused.
const MAX_UPLOAD_CHARS = 8000000;

// Android puts no limit of its own on a request, so one on a dead connection
// would keep the sync "running", and Retry disabled, until the app is closed.
// Counted from the last sign of movement: a big upload on a slow link takes long.
const UPLOAD_IDLE_LIMIT_MS = 5 * 60 * 1000;

// Cloud Code's success payload always carries all five categories as arrays.
// Its Offline.upload catches save failures and RETURNS the error (a serialized
// Error crosses Parse as {}), so anything missing a category means records
// were not saved — the local queue must survive for retry.
const isCompleteUploadResult = (result) =>
  !!result &&
  typeof result === "object" &&
  CATEGORIES.every((key) => Array.isArray(result[key]));

// The phone-side id the server echoes back on a record it actually saved.
// Crossing Parse.Cloud.run serialises a Parse.Object to plain JSON, so read the
// field directly and fall back to .get() for an unserialised object.
const offlineIdOf = (row) => {
  if (!row) return null;
  if (row.objectIdOffline) return row.objectIdOffline;
  if (typeof row.get === "function") return row.get("objectIdOffline") || null;
  return null;
};

/**
 * Remove from the phone what a sync saved, and nothing else.
 *
 * @param saved - the server's saved rows, by category
 * @param failures - what the server refused
 * @param uploaded - the queues as they were when the upload was built
 * @returns how many records left the phone
 *
 * An entry goes ONLY when we can positively confirm it saved: the server echoed
 * its local id back, or its whole category is accounted for. The second check
 * exists because entries queued by a build that predates local ids carry
 * nothing to match on, and would otherwise be re-sent on every sync.
 *
 * Every ambiguous case keeps the record. A duplicate health record is
 * recoverable; an entry deleted while it exists nowhere else is not. A record
 * queued while the upload was running is not in `uploaded`, so it stays too.
 */
const cleanupPostedOfflineForms = async (saved, failures = [], uploaded = {}) => {
  const failedCategories = new Set((failures || []).map((failure) => failure?.category));

  const drain = async (category) => {
    const savedRows = saved?.[category] || [];
    const sent = uploaded?.[category] || [];
    const done = new Set(savedRows.map(offlineIdOf).filter(Boolean));
    if (!failedCategories.has(category) && savedRows.length >= sent.length) {
      sent.forEach((record) => done.add(queuedIdOf(record)));
    }

    // A form whose resident is still waiting (or a resident whose household is)
    // has saved without a link to them. Sent again after they save, the server
    // recognises it and makes the link; removed now, it would never be linked.
    // An entry without a local id cannot be recognised, so it is not re-sent.
    const parentCategory = PARENT_CATEGORY[category];
    const parents = parentCategory
      ? await readQueue(CATEGORY_QUEUE_KEYS[parentCategory])
      : { records: [] };
    const waiting = new Set(parents.records.map(queuedIdOf));
    const parentsSaved = new Set((saved?.[parentCategory] || []).map(offlineIdOf));
    const isHeld = (record) => {
      const parentId = parentIdOf(category, record);
      if (!record?.localObject?.objectId || !isLocalId(parentId)) return false;
      return waiting.has(parentId) || (parents.unreadable && !parentsSaved.has(parentId));
    };

    return removeFromQueue(
      CATEGORY_QUEUE_KEYS[category],
      (record) => done.has(queuedIdOf(record)) && !isHeld(record)
    );
  };

  // One at a time and in order, so parents are gone before their forms are
  // checked. One queue failing to clear must not stop the others.
  let removed = 0;
  await CATEGORIES.reduce(
    (previous, category) =>
      previous
        .then(() => drain(category))
        .then((count) => {
          removed += count;
        })
        .catch((error) => {
          console.error("cleanupPostedOfflineForms: could not clear", category, error);
        }),
    Promise.resolve()
  );
  return removed;
};

/** Split the queues into requests the server will accept, keeping their order. */
const splitIntoUploads = (queues) => {
  const empty = () =>
    Object.fromEntries(CATEGORIES.map((key) => [key, queues[key] ? [] : queues[key]]));
  const uploads = [empty()];
  let size = 0;
  CATEGORIES.forEach((category) =>
    (queues[category] || []).forEach((record) => {
      const recordSize = uploadSizeOf(record);
      if (size > 0 && size + recordSize > MAX_UPLOAD_CHARS) {
        uploads.push(empty());
        size = 0;
      }
      uploads[uploads.length - 1][category].push(record);
      size += recordSize;
    })
  );
  return uploads;
};

const CONNECTION_FAILED = 100;
const SESSION_EXPIRED = 209;
// Later requests in the same sync would only fail too.
const STOP_CODES = [CONNECTION_FAILED, SESSION_EXPIRED];

const failAll = (upload, message = "not uploaded") =>
  CATEGORIES.flatMap((category) =>
    (upload[category] || []).map((record) => ({
      category,
      offlineId: queuedIdOf(record),
      message,
    }))
  );

/** Send one request. Resolves to { saved, failures }, or { error } if it failed whole. */
const sendUpload = async (upload, metadata) => {
  const failures = [];
  const ready = {};
  await Promise.all(
    CATEGORIES.map(async (category) => {
      if (!upload[category]) {
        ready[category] = upload[category];
        return;
      }
      const records = await Promise.all(
        upload[category].map((record) =>
          loadAttachments(record).catch((error) => {
            failures.push({
              category,
              offlineId: queuedIdOf(record),
              message: `photo could not be read: ${error?.message ?? error}`,
            });
            return null;
          })
        )
      );
      ready[category] = records.filter(Boolean);
    })
  );

  const controller = new AbortController();
  const { timedOut, error, value: result } = await fulfillUnlessIdle(
    UPLOAD_IDLE_LIMIT_MS,
    (onProgress) =>
      uploadOfflineForms({ ...ready, metadata }, { signal: controller.signal, onProgress })
  );
  // Left running, it could still land beside the copy the next Retry sends.
  if (timedOut) {
    controller.abort();
    return { error: { code: CONNECTION_FAILED, message: "upload timed out" } };
  }
  if (error) return { error };
  if (isCompleteUploadResult(result)) return { saved: result, failures };
  // Some records saved and some did not. Cloud Code nests the arrays under
  // `saved` precisely so a build that predates this branch sees an incomplete
  // result and safely keeps its whole queue.
  if (result?.status === "PartialFailure" && result.saved) {
    return { saved: result.saved, failures: [...failures, ...(result.failures || [])] };
  }
  return { error: result };
};

const postOfflineForms = async () => {
  const user = await getData("currentUser");

  if (!user) {
    return { status: "Error" };
  }

  const surveyUser = await surveyingUserFailsafe(user, undefined, isEmpty);
  const { organization } = user;
  const phoneOS = Platform.OS || "";

  await giveOldRecordsAnId();
  const [queues, appVersionRaw] = await Promise.all([
    Promise.all(CATEGORIES.map((key) => readQueue(CATEGORY_QUEUE_KEYS[key]))),
    getData("appVersion"),
  ]);

  const metadata = {
    surveyingUser: surveyUser,
    surveyingOrganization: organization,
    parseUser: user.objectId,
    appVersion: appVersionRaw || "",
    phoneOS,
  };
  const offlineForms = {
    ...Object.fromEntries(
      CATEGORIES.map((key, i) => [key, queues[i].records.length > 0 ? queues[i].records : null])
    ),
    metadata,
  };

  const isConnected = await checkOnlineStatus();
  if (!isConnected) return { status: "Offline" };

  const saved = Object.fromEntries(CATEGORIES.map((key) => [key, []]));
  const failures = [];
  const errors = [];
  const uploads = splitIntoUploads(offlineForms);
  for (let i = 0; i < uploads.length; i += 1) {
    const cannotContinue = errors.some((error) => STOP_CODES.includes(error?.code));
    const result = cannotContinue
      ? { error: { message: "not uploaded" } }
      : await sendUpload(uploads[i], metadata); // eslint-disable-line no-await-in-loop
    if (result.saved) {
      CATEGORIES.forEach((key) => saved[key].push(...(result.saved[key] || [])));
      failures.push(...result.failures);
    } else {
      errors.push(result.error);
      failures.push(...failAll(uploads[i], result.error?.message));
    }
  }

  // Not one request went through. An expired session is thrown so the screen
  // can say so: retrying will not help until the surveyor signs in again.
  if (errors.length === uploads.length) {
    if (errors[0]?.code === SESSION_EXPIRED) throw errors[0];
    return { offlineForms, uploadedForms: errors[0], status: "Error" };
  }

  if (failures.length > 0) {
    return {
      offlineForms,
      uploadedForms: { status: "PartialFailure", saved, failures },
      status: "PartialFailure",
      failures,
    };
  }
  return { offlineForms, uploadedForms: saved, status: "Success" };
};

export { cleanupPostedOfflineForms, postOfflineForms };

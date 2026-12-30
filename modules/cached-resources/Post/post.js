import {
  postObjectsToClass,
  postObjectsToClassWithRelation,
} from "@app/services/parse/crud";
import checkOnlineStatus from "@modules/offline";
import { addToQueue, isLocalId } from "@modules/offline/queue";
import { fulfillWithTimeLimit, generateRandomID } from "@modules/utils";

const POST_TIMEOUT_MS = 15000;

// Parse error codes that mean no usable answer came back, as opposed to the
// server answering "no": internal error, connection failed, unreadable reply,
// timeout, too many requests.
const NO_ANSWER_CODES = [1, 100, 107, 124, 155];

const gotNoAnswer = ({ timedOut, error }) => {
  if (timedOut) return true;
  if (!error) return false;
  const message = String(error.message ?? error);
  // Waiting cannot make a refused size acceptable.
  if (/\b413\b|too large/i.test(message)) return false;
  if (typeof error.code === "number") return NO_ANSWER_CODES.includes(error.code);
  return /network|connect|timed? ?out/i.test(message);
};

const SESSION_EXPIRED = 209;

/**
 * Posts a record online under the local id the phone gave it.
 *
 * Resolves to { saved }, or to { sessionExpired } when the record has to wait
 * on this phone: no answer came back, or the surveyor must sign in again, which
 * closes the form they are on. The caller queues those.
 *
 * Throws when the server refused the record. That must not be queued: the
 * surveyor would read "saved offline" about a record that can never sync,
 * instead of seeing the error with the form still open.
 *
 * The local id travels as `objectIdOffline`, the key the sync de-duplicates on.
 * If a post that got no answer did land, the sync finds that record and returns
 * it. It cannot help if the post lands after the sync has looked: the online
 * endpoints do not check the key themselves.
 */
const postOnline = async (post, postParams, localId) => {
  const controller = new AbortController();
  const result = await fulfillWithTimeLimit(
    POST_TIMEOUT_MS,
    post(
      {
        ...postParams,
        localObject: { ...postParams.localObject, objectIdOffline: localId },
      },
      { signal: controller.signal }
    ),
    null
  );
  // The record is about to be queued. Cut off, this copy is less likely to land
  // after the sync has looked for it.
  if (result.timedOut) controller.abort();
  if (result.error?.code === SESSION_EXPIRED) return { sessionExpired: true };
  if (gotNoAnswer(result)) return { sessionExpired: false };
  if (result.error) throw result.error;
  if (!result.value) throw new Error(`${postParams.parseClass} was not saved by the server`);
  return { saved: result.value };
};

// What a caller gets back for a queued record: enough to attach forms to it,
// and why it is waiting if the surveyor can do something about it.
const queuedResult = (record, { sessionExpired } = {}) => ({
  ...record,
  isOfflineLocal: true,
  ...(sessionExpired && { sessionExpired }),
});

// A record that belongs to one still on this phone waits for it (isLocalId).
// Posted online it would point at an id the server has never heard of, and
// nothing would ever connect the two; the sync does.
const postIdentificationForm = async (postParams) => {
  const localId = `PatientID-${generateRandomID()}`;
  const isConnected = await checkOnlineStatus();
  let online;
  if (isConnected && !isLocalId(postParams.localObject?.householdId)) {
    online = await postOnline(postObjectsToClass, postParams, localId);
    if (online.saved) return JSON.parse(JSON.stringify(online.saved));
  }

  const localObject = { ...postParams.localObject, objectId: localId };
  // isOfflineLocal is on the queued record (queue routing), NOT inside localObject —
  // Cloud Code reads only form.localObject so this never reaches Parse on sync.
  await addToQueue("offlineIDForms", { ...postParams, localObject, isOfflineLocal: true });
  return queuedResult(localObject, online);
};

/** ***********************************************
 * Function to post asset id form offline offline
 * @name postForms
 * @example
 * postAssetForm(postParam);
 *
 * @param {Object} postParam Object normally configirued for for Parse-server
 *
 *********************************************** */

const postAssetForm = async (postParams) => {
  const localId = `AssetID-${generateRandomID()}`;
  const isConnected = await checkOnlineStatus();
  let online;
  if (isConnected) {
    online = await postOnline(postObjectsToClass, postParams, localId);
    if (online.saved) return JSON.parse(JSON.stringify(online.saved));
  }
  const localObject = { ...postParams.localObject, objectId: localId };
  await addToQueue("offlineAssetIDForms", { ...postParams, localObject, isOfflineLocal: true });
  return queuedResult(localObject, online);
};

const postSupplementaryFormBase = async (postParams, { offlineKey }) => {
  // Never re-key a record that already carries one, or a re-queue would
  // defeat the dedupe it exists for.
  const localId = postParams?.localObject?.objectId ?? `SupID-${generateRandomID()}`;
  const isConnected = await checkOnlineStatus();
  let online;
  const parentId = postParams?.parseParentClassID;
  if (isConnected && parentId && !postParams.isOfflineLocal && !isLocalId(parentId)) {
    // Online, the id goes as objectIdOffline: Parse rejects an objectId it
    // does not know.
    const { objectId, ...onlineObject } = postParams.localObject ?? {}; // eslint-disable-line no-unused-vars
    online = await postOnline(
      postObjectsToClassWithRelation,
      { ...postParams, localObject: onlineObject },
      localId
    );
    if (online.saved) return online.saved;
  }

  // Stamp a local id before queueing. A partially-failed sync leaves the WHOLE
  // batch on the device, so the next Retry re-sends records that already saved.
  // Cloud Code dedupes on `objectIdOffline`, which it derives from a local id,
  // and it has had a `SupID-` branch for exactly this since cf16c0f
  // (2026-07-16). Without a stamp there is no idempotency key, and a retry
  // creates a DUPLICATE health record — one more on every further retry.
  const queued = {
    ...postParams,
    localObject: { ...postParams.localObject, objectId: localId },
  };
  await addToQueue(offlineKey, queued);
  return queuedResult(queued, online);
};

/** ***********************************************
 * Function to post supplementary form offline
 * @name postSupplementaryForm
 * @example
 * postSupplementaryForm(postParam);
 *
 * @param {Object} postParams Object normally configured for Parse-Server Cloud Code
 *
 *********************************************** */
const postSupplementaryForm = (postParams) =>
  postSupplementaryFormBase(postParams, {
    offlineKey: "offlineSupForms",
  });

/** ***********************************************
 * Function to post asset supplementary form offline
 * @name postSupplementaryAssetForm
 * @example
 * postSupplementaryAssetForm(postParam);
 *
 * @param {Object} postParams Object normally configured for for Parse-Server Cloud Code
 *
 *********************************************** */
const postSupplementaryAssetForm = (postParams) =>
  postSupplementaryFormBase(postParams, {
    offlineKey: "offlineAssetSupForms",
  });

/**
 * Function to post household form. Used for creating a new household
 * @param {*} postParams
 * @returns the saved household's id, or, if it had to be queued, the queued
 * households with the new one last
 */
const postHousehold = async (postParams) => {
  const localId = `Household-${generateRandomID()}`;
  if (await checkOnlineStatus()) {
    const { saved } = await postOnline(postObjectsToClass, postParams, localId);
    if (saved) return saved.id;
  }

  const localObject = { ...postParams.localObject, objectId: localId };
  return addToQueue("offlineHouseholds", { ...postParams, localObject });
};

export {
  postAssetForm,
  postHousehold,
  postIdentificationForm,
  postSupplementaryAssetForm,
  postSupplementaryForm,
};

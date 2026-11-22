import {
  postObjectsToClass,
  postObjectsToClassWithRelation,
} from "@app/services/parse/crud";
import { getData, storeData } from "@modules/async-storage";
import checkOnlineStatus from "@modules/offline";
import { fulfillWithTimeLimit, generateRandomID } from "@modules/utils";

const POST_TIMEOUT_MS = 15000;

/**
 * Posts a record online under the local id the phone gave it. Returns the saved
 * record, or null when the save can't be confirmed (a timeout, an error, or no
 * value), in which case the caller keeps the record in the offline queue.
 *
 * The local id travels as `objectIdOffline`, the key Cloud Code de-duplicates
 * on. A post that timed out may still have landed; when the queued copy syncs,
 * Cloud Code finds that record and returns it instead of saving a second one.
 */
const postOnline = async (post, postParams, localId) => {
  const result = await fulfillWithTimeLimit(
    POST_TIMEOUT_MS,
    post({
      ...postParams,
      localObject: { ...postParams.localObject, objectIdOffline: localId },
    }),
    null
  );
  if (result.timedOut || result.error || !result.value) return null;
  return result.value;
};

const postIdentificationForm = async (postParams) => {
  const localId = `PatientID-${generateRandomID()}`;
  const isConnected = await checkOnlineStatus();
  if (isConnected) {
    const saved = await postOnline(postObjectsToClass, postParams, localId);
    if (saved) return JSON.parse(JSON.stringify(saved));
  }

  const offlineResidentIdForms = await getData("offlineIDForms");
  const localObject = { ...postParams.localObject, objectId: localId };
  // isOfflineLocal is on idParams (queue routing), NOT inside localObject —
  // Cloud Code reads only form.localObject so this never reaches Parse on sync.
  const idParams = { ...postParams, localObject, isOfflineLocal: true };

  const existing = offlineResidentIdForms ?? [];
  await storeData([...existing, idParams], "offlineIDForms");
  return { ...localObject, isOfflineLocal: true };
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
  if (isConnected) {
    const saved = await postOnline(postObjectsToClass, postParams, localId);
    if (saved) return JSON.parse(JSON.stringify(saved));
  }
  const offlineData = await getData("offlineAssetIDForms");
  const localObject = { ...postParams.localObject, objectId: localId };
  const assetIdParams = { ...postParams, localObject, isOfflineLocal: true };

  const existing = offlineData ?? [];
  await storeData([...existing, assetIdParams], "offlineAssetIDForms");
  return { ...localObject, isOfflineLocal: true };
};

const postSupplementaryFormBase = async (postParams, { offlineKey }) => {
  // Never re-key a record that already carries one, or a re-queue would
  // defeat the dedupe it exists for.
  const localId = postParams?.localObject?.objectId ?? `SupID-${generateRandomID()}`;
  const isConnected = await checkOnlineStatus();
  if (isConnected && postParams?.parseParentClassID && !postParams?.isOfflineLocal) {
    // Online, the id goes as objectIdOffline: Parse rejects an objectId it
    // does not know.
    const { objectId, ...onlineObject } = postParams.localObject ?? {}; // eslint-disable-line no-unused-vars
    const saved = await postOnline(
      postObjectsToClassWithRelation,
      { ...postParams, localObject: onlineObject },
      localId
    );
    if (saved) return saved;
  }

  // Stamp a local id before queueing. A partially-failed sync leaves the WHOLE
  // batch on the device, so the next Retry re-sends records that already saved.
  // Cloud Code dedupes on `objectIdOffline`, which it derives from a local id,
  // and it has had a `SupID-` branch for exactly this since cf16c0f
  // (2026-07-16). Without a stamp there is no idempotency key, and a retry
  // creates a DUPLICATE health record — one more on every further retry.
  //
  const supForms = await getData(offlineKey);
  const existing = supForms ?? [];
  const queued = {
    ...postParams,
    localObject: { ...postParams.localObject, objectId: localId },
  };
  await storeData([...existing, queued], offlineKey);
  return { ...queued, isOfflineLocal: true };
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
 * @returns Househould object
 */
const postHousehold = async (postParams) => {
  const isConnected = await checkOnlineStatus();

  if (isConnected) {
    const result = await fulfillWithTimeLimit(
      POST_TIMEOUT_MS,
      postObjectsToClass(postParams),
      null
    );
    if (result.timedOut) throw new Error("postHousehold timed out");
    if (result.error) throw result.error;
    if (!result.value) throw new Error("postHousehold returned null");
    return result.value.id;
  }

  const households = await getData("offlineHouseholds");
  const localObject = { ...postParams.localObject, objectId: `Household-${generateRandomID()}` };
  const householdParams = { ...postParams, localObject };

  const existing = households ?? [];
  const forms = [...existing, householdParams];
  await storeData(forms, "offlineHouseholds");
  return forms;
};

export {
  postAssetForm,
  postHousehold,
  postIdentificationForm,
  postSupplementaryAssetForm,
  postSupplementaryForm,
};

import selectedENV from "@app/environment";
import client from "@app/services/parse/client";
import {
  dedupeResidents,
  RESIDENT_QUERY_FIELDS,
} from "@modules/resident-fields";

import {
  customMultiParamQueryService,
  customMultiValueArrayService,
  customQueryService,
} from "./custom-queries";

const { TEST_MODE } = selectedENV;

/**
 * Lazy-load Parse instance on first use
 * This defers initialization until tests have properly set up Parse configuration
 */
let parseInstance = null;

function getParse() {
  if (!parseInstance) {
    parseInstance = client(TEST_MODE);
  }
  return parseInstance;
}

/**
 * Run a Cloud function that saves records, sending it exactly once.
 *
 * With no reply, the SDK sends a request again, up to five times. The server
 * recognises a repeated record only once the first copy has finished saving, so
 * a copy sent in the meantime is stored as a second record. Callers keep the
 * record on the phone instead, and it goes up again later under the same id.
 *
 * The SDK has one attempt limit for everything and reads it when a request
 * fails, so it stays lowered until the last of these requests has settled.
 * Aborting `signal` cuts the request off; `onProgress` is called as data moves.
 */
let sending = 0;
let usualAttemptLimit;
async function sendOnce(name, params, { signal, onProgress } = {}) {
  const { CoreManager } = getParse();
  if (sending === 0) {
    usualAttemptLimit = CoreManager.get("REQUEST_ATTEMPT_LIMIT");
    CoreManager.set("REQUEST_ATTEMPT_LIMIT", 1);
  }
  sending += 1;
  try {
    return await CoreManager.getCloudController().run(name, params, {
      progress: onProgress,
      requestTask: (request) => {
        if (signal?.aborted) request.abort();
        else signal?.addEventListener("abort", () => request.abort());
      },
    });
  } finally {
    sending -= 1;
    if (sending === 0) CoreManager.set("REQUEST_ATTEMPT_LIMIT", usualAttemptLimit);
  }
}

function retrieveHelloFunction() {
  return getParse().Cloud.run("hello").then((result) => result);
}

function residentIDQuery(params) {
  const { parseParam, limit } = params;
  return new Promise((resolve, reject) => {
    const Parse = getParse();
    const Model = Parse.Object.extend("SurveyData");
    const query = new Parse.Query(Model);

    query.descending("createdAt");

    // containedIn, never equalTo. Records carry the string that was COLLECTED
    // and one organization's are spread across several: in production Rayjon
    // has 185 rows under "Rayjon" and 1196 under "Rayjon Eye Clinic", so
    // matching a single string showed 15 surveyors 11% of their own data and
    // two DR Missions accounts none at all. A bare string is wrapped so an
    // unrecognised organization still sees its own records.
    query.containedIn(
      "surveyingOrganization",
      Array.isArray(parseParam) ? parseParam : [parseParam]
    );
    query.limit(limit);

    // Same field list as parseSearch: both write `residentData`, so if they
    // disagreed the cache contents would depend on which path wrote last.
    query.select(...RESIDENT_QUERY_FIELDS);

    query.find().then(
      (records) => {
        const deDuplicatedRecords = dedupeResidents(records);
        resolve(JSON.parse(JSON.stringify(deDuplicatedRecords)));
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function countService(params) {
  return new Promise((resolve, reject) => {
    getParse().Cloud.run("countService", params).then(
      (result) => {
        resolve(result);
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function postObjectsToClass(params, options) {
  return sendOnce("postObjectsToClass", params, options);
}

function postObjectsToClassWithRelation(params, options) {
  return sendOnce("postObjectsToClassWithRelation", params, options);
}

function getObjectsByGeolocation(params) {
  return new Promise((resolve, reject) => {
    getParse().Cloud.run("geoQuery", params).then(
      (result) => {
        resolve(result);
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function postOfflineForms(params) {
  return new Promise((resolve, reject) => {
    getParse().Cloud.run("postOfflineForms", params).then(
      (result) => {
        resolve(result);
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function uploadOfflineForms(params, options) {
  return sendOnce("uploadOfflineForms", params, options);
}

function aggregateStats(params) {
  return new Promise((resolve, reject) => {
    if (TEST_MODE) {
      console.log('aggregateStats: Called'); // eslint-disable-line
    }
    getParse().Cloud.run("aggregateStats", params).then(
      (result) => {
        if (TEST_MODE) {
          console.log('aggregateStats: Success'); // eslint-disable-line
        }
        resolve(result);
      },
      (error) => {
        if (TEST_MODE) {
          console.error('aggregateStats: Error details:', { message: error?.message, code: error?.code }); // eslint-disable-line
        }
        reject(error);
      }
    );
  });
}

function aggregateStatsItems(params) {
  return new Promise((resolve, reject) => {
    getParse().Cloud.run("aggregateStatsItems", params).then(
      (result) => {
        resolve(result);
      },
      (error) => {
        reject(error);
      }
    );
  });
}

/**
 * Upload a photo and get back the reference a record stores it by.
 *
 * Creating a record sends the image itself and the server makes the file.
 * updateObject only copies the values it is given, so for an update the file
 * has to exist first. The name is the one the server uses.
 * @param {string} photo - Image as a data URI
 * @returns {Promise<object>} File reference, for updateObjectInClass
 */
async function uploadPhoto(photo) {
  const { File } = getParse();
  const file = await new File("memberProfPic.png", { base64: photo }).save();
  return file.toJSON();
}

/**
 * Update an existing object in a Parse class via the updateObject cloud function.
 * Runs server-side with master key, bypassing client ACL restrictions.
 * Audit trail (editedBy, editedAt) is added client-side before the cloud call.
 * @param {string} parseClass - Parse class name (e.g., 'SurveyData', 'Vitals', 'FormResults')
 * @param {string} objectId - Object ID to update
 * @param {object} updateFields - Fields to update {fieldName: value}
 * @param {string} surveyingUser - Current user making the edit (for audit trail)
 * @returns {Promise<object>} Updated Parse object
 */
function updateObjectInClass(parseClass, objectId, updateFields, surveyingUser) {
  return new Promise((resolve, reject) => {
    if (!surveyingUser) {
      reject(new Error('surveyingUser is required for audit trail'));
      return;
    }

    // Parse metadata fields that should not be updated (reserved in Parse)
    const parseReservedFields = new Set([
      'objectId',
      'createdAt',
      'updatedAt',
      'className',
      '__type',
      'ACL',
      'sessionToken',
      'authData',
    ]);

    // Build localObject: user fields (excluding reserved/audit/pointer/parse-object fields) + audit trail
    const localObject = {};
    if (updateFields && typeof updateFields === 'object') {
      Object.entries(updateFields).forEach(([key, value]) => {
        // Skip Parse reserved fields and audit fields
        if (parseReservedFields.has(key) || key === 'editedBy' || key === 'editedAt') {
          return;
        }
        
        // Skip Parse Pointer fields (__type === 'Pointer')
      // eslint-disable-next-line no-underscore-dangle
      if (value && typeof value === 'object' && value.__type === 'Pointer') {
          return;
        }
        
        // Skip Parse Object instances (have className and .save method or toJSON)
        // Check if it looks like a Parse Object by checking for Parse-specific methods
        if (value && typeof value === 'object' && (value.className || (typeof value.save === 'function' && typeof value.toJSON === 'function'))) {
          return; // Skip Parse Objects
        }
        
        // Include the field if it's a primitive or plain serializable object
        localObject[key] = value;
      });
    }
    localObject.editedBy = surveyingUser;
    localObject.editedAt = new Date();

    getParse().Cloud.run('updateObject', {
      parseClass,
      parseClassID: objectId,
      localObject,
    }).then(resolve, reject);
  });
}

export {
  aggregateStats,
  aggregateStatsItems,
  countService,
  customMultiParamQueryService,
  customMultiValueArrayService,
  customQueryService,
  getObjectsByGeolocation,
  postObjectsToClass,
  postObjectsToClassWithRelation,
  postOfflineForms,
  residentIDQuery,
  retrieveHelloFunction,
  updateObjectInClass,
  uploadOfflineForms,
  uploadPhoto,
};

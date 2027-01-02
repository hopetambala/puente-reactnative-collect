import { loadOrganizationScopeCached } from "@modules/organization";
import {
  dedupeResidents,
  RESIDENT_QUERY_FIELDS,
} from "@modules/resident-fields";
import { residentSearchQuery } from "@modules/resident-search";
import { getFindRecordsLimit } from "@modules/settings";
import { Parse } from "parse/react-native";

/**
 * Fetch a single resident by objectId from Parse.
 * Returns serialized plain JSON (same shape as parseSearch results), or null on error/offline resident.
 * @param {string} objectId
 * @returns {Promise<object|null>}
 */
const fetchResidentById = async (objectId) => {
  if (!objectId || objectId.startsWith("PatientID-")) return null;
  try {
    const query = new Parse.Query("SurveyData");
    const record = await query.get(objectId);
    return JSON.parse(JSON.stringify(record));
  } catch (e) {
    return null;
  }
};

const parseSearch = async (surveyingOrganization, qry) => {
  // EVERY string this organization's records may carry. Records hold what was
  // COLLECTED, and one organization's are spread across several — in
  // production (2026-08-28, app id vBdTHqQU31) Rayjon has 185 SurveyData rows
  // under "Rayjon" and 1196 under "Rayjon Eye Clinic". Scoping this search
  // with equalTo on the account's own string showed that surveyor 13% of their
  // own residents, and a DR Missions account 1.8% — with no error. Because
  // this is the search that answers "does this person already have a record?",
  // the missing 87% came back as a NEW resident.
  //
  // The CACHED resolver: search runs on every debounced keystroke, and hitting
  // the network for a table that changes monthly made every search two
  // round-trips instead of one. It reads the set the populate paths persist,
  // falls back to the network only when nothing is cached, and falls back to
  // [organization] on any failure — it narrows, never blanks.
  const organizationValues = await loadOrganizationScopeCached(surveyingOrganization);

  // The surveyor's own cap (Settings -> Find Records), not a hardcoded one.
  const limit = await getFindRecordsLimit();

  return new Promise((resolve, reject) => {
    const query = residentSearchQuery(qry);

    // The limit must live on the composite query — Parse ignores subquery
    // limits under Query.or and defaults the composite to 100, which would
    // silently cap the auto-populated offline cache.
    query.limit(limit);

    // 892 -> 452 bytes/row (1.70 MB -> 0.86 MB at the 2000-row cap). These
    // results become the offline resident cache, so the list is the union of
    // every field read off a resident anywhere in the app, not a guess.
    query.select(...RESIDENT_QUERY_FIELDS);

    query.descending("updatedAt");

    query.containedIn("surveyingOrganization", organizationValues);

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
};

export { fetchResidentById };
export default parseSearch;

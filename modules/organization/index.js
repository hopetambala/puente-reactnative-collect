import selectedENV from "@app/environment";
import client from "@app/services/parse/client";
import { getData, storeData } from "@modules/async-storage";

/** AsyncStorage key for the last known organization set. */
export const ORGANIZATION_CACHE_KEY = "organization_set";

/** Cap on the organization read; they are created by hand and number in dozens. */
export const ORGANIZATION_FETCH_LIMIT = 500;

/**
 * Case- and accent-insensitive fold. Kept identical to the resolvers in
 * puente-node-cloudcode (cloud/src/services/organization/organization.js) and
 * puente-react-nextjs-platform (app/modules/organization/index.js). If the
 * three diverge, the three systems disagree about who owns a record.
 */
export function normalizeOrganizationName(value) {
  if (typeof value !== "string") return null;
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();
}

/**
 * Every `surveyingOrganization` string that belongs to one organization.
 *
 * Records carry the string that was COLLECTED, and one organization's records
 * are spread across several. Measured in production 2026-08-29: DR Missions
 * has 11 rows under "DR Missions" and 611 under "DRMT"; Rayjon has 185 under
 * "Rayjon" and 1196 under "Rayjon Eye Clinic". Filtering on a single string
 * showed those surveyors 1% and 11% of their own organization's records, and
 * two DR Missions accounts saw nothing at all.
 *
 * Use with `containedIn`, never `equalTo`.
 *
 * Falls back to `[name]` whenever the organization cannot be identified — an
 * unrecognised organization must still see its own records.
 */
export function organizationMatchValues(name, organizations = []) {
  const wanted = normalizeOrganizationName(name);
  // A blank organization resolves to NOTHING, deliberately. The internal-test
  // bucket carries an empty string among its aliases in production, so a blank
  // account would otherwise fold to "" and match it — handing 11 accounts the
  // records of a bucket that is not theirs. Blank is a data-quality problem to
  // surface, never a tenancy to infer.
  if (!wanted) return [name];

  const matches = organizations.filter((org) => {
    // The canonical name is always an implicit alias.
    const candidates = [org.name, ...(org.aliases || [])];
    return candidates.some(
      (candidate) => normalizeOrganizationName(candidate) === wanted
    );
  });

  // Two organizations claiming one alias is an ops problem. Narrow to the
  // literal string rather than guessing which tenant the surveyor belongs to.
  if (matches.length !== 1) return [name];

  const org = matches[0];
  return Array.from(
    new Set([org.name, ...(org.aliases || [])].filter(Boolean))
  );
}

const toPlain = (records) =>
  records.map((r) => ({
    objectId: r.id,
    name: r.get("name"),
    shortCode: r.get("shortCode"),
    aliases: r.get("aliases") || [],
  }));

/**
 * The organization set for this surveyor, cached for offline use.
 *
 * Collect is offline-first, so this must not depend on a connection: a scope
 * that only resolves online would narrow every surveyor's records the moment
 * they lose signal, which in the field is most of the time. The set is written
 * to AsyncStorage on every successful read and served from there otherwise.
 */
export async function loadOrganizationScope(organization, parseInstance) {
  // Lazily built so importing this module does not initialise Parse, and so
  // tests can inject a stub.
  const Parse = parseInstance || client(selectedENV.TEST_MODE);
  let organizations = null;

  try {
    const query = new Parse.Query("Organization");
    query.select("name", "shortCode", "aliases", "active");
    query.limit(ORGANIZATION_FETCH_LIMIT);
    organizations = toPlain(await query.find());
    await storeData(organizations, ORGANIZATION_CACHE_KEY);
  } catch (error) {
    // Offline, or the read failed. Fall back to the last known set.
    try {
      organizations = await getData(ORGANIZATION_CACHE_KEY);
    } catch (cacheError) {
      organizations = null;
    }
  }

  if (!organizations || !organizations.length) return [organization];
  return organizationMatchValues(organization, organizations);
}

/**
 * The organization scope, served from cache when there is one.
 *
 * `loadOrganizationScope` above queries the Organization class on every call,
 * which is correct for the deliberate populate paths — they run once and should
 * pick up alias edits. Resident search is different: it calls this on every
 * debounced keystroke, and hitting the network for a table that changes maybe
 * monthly turned a one-round-trip search into two. On a field connection that
 * doubles the latency of every search a surveyor types.
 *
 * Reads the set the populate paths already persisted, and only goes to the
 * network when nothing is cached at all. Like its sibling it narrows, never
 * blanks: any failure falls back to [organization].
 */
export async function loadOrganizationScopeCached(organization, parseInstance) {
  let organizations = null;
  try {
    organizations = await getData(ORGANIZATION_CACHE_KEY);
  } catch (error) {
    organizations = null;
  }

  // Nothing cached yet — a fresh install, or a sign-in before any populate
  // path has run. (The "Clear Cached ID Forms" control does NOT reach this key;
  // invalidateResidentCache deletes only `residentData`.) Pay for the read
  // once; loadOrganizationScope writes the cache on its way through.
  //
  // Staleness is bounded: useHomeStats, offline.context and cached-resources
  // all still call the uncached resolver, so alias edits land on the next home
  // screen load rather than needing a reinstall.
  if (!organizations || !organizations.length) {
    return loadOrganizationScope(organization, parseInstance);
  }

  return organizationMatchValues(organization, organizations);
}

/** Never offered to a new account: a junk bucket, not a partner. */
const NON_SELECTABLE_SHORT_CODES = new Set(["internal-test"]);

/**
 * Whether a stored organization string is a name a person could have meant.
 *
 * Rejects blanks and a stringified object ("[object Object]"), which is what
 * String() makes of a picker's option object. One signup did send that, and it
 * became an Organization row that anyone picking it was filed under. Kept
 * identical to isRealOrganizationName in Manage and cloudcode.
 */
export function isRealOrganizationName(name) {
  if (typeof name !== "string" || name.trim() === "") return false;
  return !/^\[object [A-Za-z]+\]$/.test(name.trim());
}

/** Cache key for the selectable names, separate from the alias-set cache. */
export const ORGANIZATION_NAMES_CACHE_KEY = "organization_names";

/**
 * The organization names a NEW account may choose from.
 *
 * Reads the `Organization` class directly rather than going through
 * `cacheAutofillData`, for two reasons. That cache derives its list from
 * `_User.organization` free-text strings — the junk this class exists to
 * replace — and it is populated only after login, so a fresh install has
 * nothing on the signup screen, which is the exact moment the list is for.
 * (It has also been broken since January 2022: the function returns itself
 * instead of the array.)
 *
 * `Organization` carries public read, so this works before anyone signs in.
 *
 * Offline-first, like loadOrganizationScope: the set is cached on every
 * successful read and served from the cache otherwise. Returns an empty list
 * rather than throwing when there is nothing — the field then degrades to free
 * text, which is exactly today's behaviour, and the server still resolves or
 * refuses whatever is typed.
 */
export async function loadSelectableOrganizations(parseInstance) {
  const Parse = parseInstance || client(selectedENV.TEST_MODE);

  try {
    const query = new Parse.Query("Organization");
    query.select("name", "shortCode", "active");
    query.limit(ORGANIZATION_FETCH_LIMIT);
    const records = await query.find();

    const names = records
      .filter((r) => r.get("active") !== false)
      .filter((r) => !NON_SELECTABLE_SHORT_CODES.has(r.get("shortCode")))
      .map((r) => r.get("name"))
      .filter(isRealOrganizationName)
      // Sorted for scanning, not insertion-ordered. Accent-aware because the
      // names are Spanish.
      .sort((a, b) => a.localeCompare(b, "es"));

    await storeData(names, ORGANIZATION_NAMES_CACHE_KEY);
    return names;
  } catch (error) {
    try {
      const cached = await getData(ORGANIZATION_NAMES_CACHE_KEY);
      // An older build may have cached a junk name before this filter existed.
      return (cached || []).filter(isRealOrganizationName);
    } catch (cacheError) {
      return [];
    }
  }
}

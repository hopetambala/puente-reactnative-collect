import { Parse } from "parse/react-native";

/**
 * Who a typed name or ID finds. Both resident searches use this, online and
 * offline: Find Records, and the search inside forms that answers "does this
 * person already have a record?". A miss there is how somebody gets entered
 * twice, so the rules live in one place rather than in four.
 */

/**
 * Every field "Search by name or ID" actually searches.
 *
 * The placeholder promised an ID search that did not exist -- only fname and
 * lname were queried -- so a surveyor who typed a resident's cedula got an
 * empty list and could reasonably conclude the person was not in the system.
 *
 * `cedulaNumber` is the Dominican national identity card; its own label in
 * en.json is "License Number" and in es.json "Numero de cedula". `householdId`
 * is the other identifier field staff read off a paper form -- treat it as a
 * label, not a key: it is not unique by construction.
 *
 * Deliberately NOT `fullTextSearchIndex`: IdentificationForm writes that only
 * at collection time and it holds no ID field at all, so searching it would
 * hide every record collected before it existed.
 */
export const SEARCHABLE_FIELDS = Object.freeze([
  "fname",
  "lname",
  "nickname",
  "cedulaNumber",
  "householdId",
]);

/** The fields a person's full name is split across. */
const NAME_FIELDS = Object.freeze(["fname", "lname"]);

/** "Jean-Baptiste" and "Jean Baptiste" are typed and stored interchangeably. */
const SEPARATOR = "[\\s-]";

const ACCENTED = {
  a: "àáâãäå",
  c: "ç",
  e: "èéêë",
  i: "ìíîï",
  n: "ñ",
  o: "òóôõö",
  u: "ùúûü",
  y: "ýÿ",
};

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A pattern for `word` that ignores accents, in what is typed and in what is stored. */
const ignoringAccents = (word) =>
  Array.from(word.normalize("NFC"), (char) => {
    const letter = char.normalize("NFD").charAt(0);
    const accented = ACCENTED[letter.toLowerCase()];
    // Both cases, so this does not depend on how the database folds them, and
    // the letter as typed, in case it carries an accent the table lacks.
    return accented
      ? `[${char}${letter}${accented}${accented.toUpperCase()}]`
      : escapeRegex(char);
  }).join("");

/**
 * `phrase` is the whole query, for comparing with one field. `words` is each
 * word of it as the start of a word in a name; empty unless there are several,
 * because a single word is a prefix search on the field.
 */
const searchPatterns = (typed) => {
  const words = String(typed || "")
    .split(new RegExp(`${SEPARATOR}+`))
    .filter(Boolean)
    .map(ignoringAccents);

  return {
    phrase: words.join(`${SEPARATOR}+`),
    words: words.length > 1 ? words.map((word) => `(^|${SEPARATOR})${word}`) : [],
  };
};

const fieldMatches = (field, pattern) => {
  const query = new Parse.Query("SurveyData");
  query.matches(field, pattern, "i");
  return query;
};

/**
 * The online search: a field starts with everything that was typed, or every
 * word typed starts a word of the person's first or last name.
 *
 * The second half is what finds "Maria Lopez". No single field holds a first
 * AND a last name, so comparing the whole query with each field found nobody.
 * It needs no word order, and lets people leave out a middle name or a second
 * surname.
 *
 * Callers must add the organization scope and the limit to what this returns:
 * Parse drops a limit set on the queries inside an OR.
 *
 * Case-insensitive because field users type lowercase and the data is
 * capitalized; Parse's `startsWith` is case-SENSITIVE. The "i" modifier keeps
 * MongoDB from using a field index, so this scans the organization's residents;
 * acceptable at our collection size.
 */
export const residentSearchQuery = (typed) => {
  const { phrase, words } = searchPatterns(typed);
  const alternatives = SEARCHABLE_FIELDS.map((field) => fieldMatches(field, `^${phrase}`));

  if (words.length) {
    alternatives.push(
      Parse.Query.and(
        ...words.map((word) =>
          Parse.Query.or(...NAME_FIELDS.map((field) => fieldMatches(field, word)))
        )
      )
    );
  }

  return Parse.Query.or(...alternatives);
};

const valueOf = (resident, field) => String(resident?.[field] ?? "");

/**
 * The same rules as residentSearchQuery, for a resident already on the phone.
 * Takes the query once so a list of thousands compiles its patterns once.
 */
export const residentMatcher = (typed) => {
  const { phrase, words } = searchPatterns(typed);
  const startsWithPhrase = new RegExp(`^${phrase}`, "i");
  const startsWord = words.map((word) => new RegExp(word, "i"));

  return (resident) =>
    SEARCHABLE_FIELDS.some((field) => startsWithPhrase.test(valueOf(resident, field))) ||
    (startsWord.length > 0 &&
      startsWord.every((word) =>
        NAME_FIELDS.some((field) => word.test(valueOf(resident, field)))
      ));
};

/**
 * For the list shown without a signal: everyone the online search would find,
 * plus the middle of a name ("pez" finds Lopez), which only the phone matches.
 */
export const offlineResidentMatcher = (typed) => {
  const matchesOnlineRules = residentMatcher(typed);
  const containsPhrase = new RegExp(searchPatterns(typed).phrase, "i");

  return (resident) =>
    matchesOnlineRules(resident) ||
    containsPhrase.test(NAME_FIELDS.map((field) => valueOf(resident, field)).join(" ")) ||
    containsPhrase.test(valueOf(resident, "nickname"));
};

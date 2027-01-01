/**
 * The two resident searches must not drift apart again.
 *
 * Collect has two resident lookups, and they are near-copies:
 *
 *   FindResidents/_utils        — the Find Records tab
 *   ResidentIdSearchbar/utils   — the searchbar used DURING collection
 *
 * Being copies is how they diverged. Before 2026-09-10 the Find Records one
 * had case-insensitive anchored matching, a limit on the composite OR query,
 * and (briefly) nothing else did: the collection-path one still used
 * case-sensitive `startsWith`, put its limit on subqueries where Parse
 * discards it, and scoped with `equalTo` on a single organization string.
 *
 * Both feed the same decision — "does this person already have a record?" —
 * so a field one searches and the other does not means the same query returns
 * different people depending on which screen you are standing in, and the
 * screen that returns less is the one that causes a duplicate person.
 *
 * WHO a search matches now lives in one place, `@modules/resident-search`, and
 * this asserts that both use it and add no matching of their own. The scope,
 * the limit and the selected fields are still written twice, so those are still
 * compared here.
 */
import { SEARCHABLE_FIELDS } from '@modules/resident-search';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const SOURCES = {
  'FindResidents/_utils': read('FindResidents/_utils/index.js'),
  'ResidentIdSearchbar/utils': read('ResidentIdSearchbar/utils/index.js'),
};

describe('the two resident searches agree', () => {
  it.each(Object.entries(SOURCES))(
    '%s matches people with the shared rules and none of its own',
    (name, src) => {
      expect(src).toContain('residentSearchQuery(qry)');
      expect(src).not.toMatch(/\.matches\(|Query\.(or|and)\(|SEARCHABLE_FIELDS/);
      // startsWith is case-SENSITIVE: prefix "t" matched 0 testORG records
      // while "T" matched 58. Field users type lowercase.
      SEARCHABLE_FIELDS.forEach((field) => {
        expect(src).not.toContain(`startsWith("${field}"`);
      });
    }
  );

  it('include the identifier fields the placeholder promises', () => {
    // "Search by name or ID" — cedulaNumber is the national identity card,
    // householdId the label staff read off a paper form.
    expect(SEARCHABLE_FIELDS).toEqual(
      expect.arrayContaining(['cedulaNumber', 'fname', 'householdId', 'lname', 'nickname'])
    );
  });

  it.each(Object.entries(SOURCES))(
    '%s scopes with containedIn over the alias set, never equalTo one string',
    (name, src) => {
      expect(src).toContain('containedIn("surveyingOrganization"');
      expect(src).toContain('loadOrganizationScope');
      expect(src).not.toMatch(/equalTo\(\s*"surveyingOrganization"/);
    }
  );

  it.each(Object.entries(SOURCES))(
    '%s asks for the same fields it caches',
    (name, src) => {
      // Both write `residentData`. If they asked for different fields, the
      // cache contents would depend on which path happened to write last.
      expect(src).toContain('RESIDENT_QUERY_FIELDS');
      expect(src).toContain('query.select(');
    }
  );

  it.each(Object.entries(SOURCES))(
    '%s takes its cap from the surveyor’s setting, not a hardcoded number',
    (name, src) => {
      expect(src).toContain('getFindRecordsLimit');
      // Parse discards subquery limits under Query.or, so the cap has to be
      // applied to the composite query.
      expect(src).toContain('query.limit(limit)');
    }
  );
});

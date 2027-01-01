/**
 * The edges of the matching rules. Who each search finds is covered where it
 * matters: residentFullNameSearch.integration.test.js (the database) and
 * residentFullNameSearch.unit.test.js (the lists on the phone).
 */
import {
  offlineResidentMatcher,
  residentMatcher,
  residentSearchQuery,
} from "@modules/resident-search";

const where = (typed) => residentSearchQuery(typed).toJSON().where;

describe("residentSearchQuery", () => {
  it("adds nothing to a one-word search, so it costs the server what it did before", () => {
    expect(where("maria").$or.map((clause) => Object.keys(clause))).toEqual([
      ["fname"],
      ["lname"],
      ["nickname"],
      ["cedulaNumber"],
      ["householdId"],
    ]);
  });

  it("adds one clause to a full-name search, however many names there are", () => {
    expect(where("maria lopez").$or).toHaveLength(6);
    expect(where("maria jose lopez garcia").$or).toHaveLength(6);
  });

  it.each(["", "   ", "-", undefined, null])("treats %j as nothing typed", (typed) => {
    expect(where(typed)).toEqual(where(""));
  });
});

describe.each([
  ["residentMatcher", residentMatcher],
  ["offlineResidentMatcher", offlineResidentMatcher],
])("%s", (_name, matcher) => {
  it("lists everyone when nothing is typed, even a record with no name", () => {
    expect([{}, { fname: "Ana" }, null].filter(matcher(""))).toHaveLength(3);
  });

  it("does not find a record with no name, or the word 'undefined' in one", () => {
    expect([{}, { fname: "Ana" }, null].filter(matcher("undefined"))).toEqual([]);
    expect([{}, { fname: "Ana" }, null].filter(matcher("null null"))).toEqual([]);
  });

  it("finds an ID stored as a number", () => {
    expect([{ householdId: 1204 }].filter(matcher("120"))).toHaveLength(1);
  });

  it.each(["Šimun", "Nguyễn", "Łukasz"])("finds %s typed exactly as it is stored", (name) => {
    expect([{ fname: name }].filter(matcher(name))).toHaveLength(1);
    // The same letters with the accent as a separate character.
    expect([{ fname: name }].filter(matcher(name.normalize("NFD")))).toHaveLength(1);
  });

  it("finds a name stored without accents when they are typed", () => {
    expect([{ fname: "Nunez" }].filter(matcher("NÚÑEZ"))).toHaveLength(1);
  });
});

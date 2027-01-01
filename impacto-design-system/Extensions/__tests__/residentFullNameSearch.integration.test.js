/**
 * Both online resident searches, against a real Parse Server and MongoDB.
 *
 * The unit tests mock Parse.Query, so they can only say which calls were made.
 * They stayed green while "Maria Lopez" found nobody: each field was compared
 * with the whole query, and no single field holds a first AND a last name. What
 * matters is who comes back, and only a database can answer that.
 */
import {
  ORGANIZATION,
  ORGANIZATION_ALIAS,
  OTHER_ORGANIZATION,
  RESIDENTS,
  SEARCHES,
} from "@app/test/fixtures/residentSearch";
import hooks from "@app/test/hooks";
import searchFindRecords from "@impacto-design-system/Extensions/FindResidents/_utils";
import searchDuringCollection from "@impacto-design-system/Extensions/ResidentIdSearchbar/utils";
import { Parse } from "parse/react-native";

const mockGetFindRecordsLimit = jest.fn();
jest.mock("@modules/settings", () => ({
  getFindRecordsLimit: (...args) => mockGetFindRecordsLimit(...args),
}));

jest.mock("@modules/organization", () => ({
  loadOrganizationScopeCached: jest.fn(async () => [
    "Search Test Org",
    "Search Test Org Clinic",
  ]),
}));

hooks();

const saveResidents = (residents) =>
  Parse.Object.saveAll(
    residents.map(({ objectId, ...fields }) => new Parse.Object("SurveyData", fields)),
    { useMasterKey: true }
  );

const fullNames = (residents) =>
  residents.map(({ fname, lname }) => `${fname} ${lname}`).sort();

const namesOf = (keys) =>
  fullNames(RESIDENTS.filter(({ objectId }) => keys.includes(objectId)));

beforeAll(async () => {
  const [mariaJose] = RESIDENTS;
  await saveResidents([
    ...RESIDENTS,
    // The same person entered twice, and a namesake we must never see.
    mariaJose,
    { ...mariaJose, surveyingOrganization: OTHER_ORGANIZATION, sex: "Male" },
  ]);
});

beforeEach(() => {
  mockGetFindRecordsLimit.mockResolvedValue(2000);
});

describe.each([
  ["Find Records", searchFindRecords],
  ["the search during collection", searchDuringCollection],
])("%s, online", (_name, parseSearch) => {
  it.each(SEARCHES)("%j finds %j", async (typed, expected) => {
    const found = await parseSearch(ORGANIZATION, typed);

    expect(fullNames(found)).toEqual(namesOf(expected));
  });

  it("finds a full name recorded under the organization's other name", async () => {
    const [found] = await parseSearch(ORGANIZATION, "Ana Lopez");

    expect(found.surveyingOrganization).toBe(ORGANIZATION_ALIAS);
  });

  it("never returns another organization's resident for a full name", async () => {
    const found = await parseSearch(ORGANIZATION, "Maria Lopez");

    expect(found.map((r) => r.surveyingOrganization)).toEqual([ORGANIZATION]);
    expect(found.map((r) => r.sex)).toEqual(["Female"]);
  });

  it("keeps the limit and the selected fields on a full-name search", async () => {
    mockGetFindRecordsLimit.mockResolvedValue(1);
    await saveResidents(
      ["Uno", "Unico"].map((lname) => ({
        fname: "Limite",
        lname,
        signature: "not-selected",
        surveyingOrganization: ORGANIZATION,
      }))
    );

    const found = await parseSearch(ORGANIZATION, "Limite Un");

    expect(found).toHaveLength(1);
    expect(found[0]).not.toHaveProperty("signature");
  });

  it("still lists everyone when nothing is typed", async () => {
    const found = await parseSearch(ORGANIZATION, "");

    expect(fullNames(found)).toEqual(
      expect.arrayContaining(namesOf(RESIDENTS.map((r) => r.objectId)))
    );
  });
});

import { customMultiParamQueryService, customQueryService } from "@app/services/parse/crud";
import { getData, storeData } from "@modules/async-storage";
import populateCache from "@modules/cached-resources/populate-cache";
import { cacheAutofillData, customFormsQuery } from "@modules/cached-resources/read";
import checkOnlineStatus from "@modules/offline";
import { loadOrganizationScope } from "@modules/organization";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("@app/environment", () => ({ AWS_LAMBDA_URL: "http://autofill.test" }));
jest.mock("@app/services/parse/crud", () => ({
  customMultiParamQueryService: jest.fn(),
  customQueryService: jest.fn(),
}));
jest.mock("@app/services/tasky", () => jest.fn());
jest.mock("@modules/offline", () => jest.fn());
jest.mock("@modules/organization", () => ({ loadOrganizationScope: jest.fn() }));

const user = (organization) => ({ get: () => organization });

const serverHas = ({ users = [], surveys = [] }) =>
  customQueryService.mockImplementation((skip, limit, model) =>
    Promise.resolve(model === "User" ? users : surveys)
  );

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(console, "log").mockImplementation(() => {});
  checkOnlineStatus.mockResolvedValue(true);
  loadOrganizationScope.mockResolvedValue(["Test Org"]);
  axios.get.mockResolvedValue({ data: [{ City: "Testville" }, { City: "testville" }] });
  serverHas({});
});

afterEach(() => jest.restoreAllMocks());

describe("cacheAutofillData", () => {
  it("saves each organization once, along with the lists from the service", async () => {
    serverHas({
      users: [user("Test Org"), user("TEST ORG "), user("Other Org"), user(""), user(undefined)],
      surveys: [{ communityname: "Northside" }, { communityname: "Eastside" }, {}],
    });

    await cacheAutofillData("Test Org");

    expect(await getData("autofill_information")).toEqual({
      City: ["Testville"],
      CommunitiesUserEntered: ["Eastside", "Northside"],
      organization: ["Test Org", "Other Org"],
    });
  });

  it("fails when the autofill service fails, and keeps the lists saved before", async () => {
    await storeData({ City: ["Saved earlier"] }, "autofill_information");
    axios.get.mockRejectedValue(new Error("service down"));

    await expect(cacheAutofillData("Test Org")).rejects.toThrow("service down");
    expect(await getData("autofill_information")).toEqual({ City: ["Saved earlier"] });
  });

  it("fails when the communities cannot be read, instead of never finishing", async () => {
    customQueryService.mockImplementation((skip, limit, model) =>
      model === "User" ? Promise.resolve([]) : Promise.reject(new Error("no surveys"))
    );

    await expect(cacheAutofillData("Test Org")).rejects.toThrow("no surveys");
  });

  it("still saves the lists from the service when the users cannot be read", async () => {
    customQueryService.mockRejectedValue(new Error("no users"));

    await cacheAutofillData("Test Org");

    expect(await getData("autofill_information")).toEqual({ City: ["Testville"] });
  });

  it("uses the saved lists without a connection", async () => {
    await storeData({ City: ["Saved earlier"] }, "autofill_information");
    checkOnlineStatus.mockResolvedValue(false);

    expect(await cacheAutofillData("Test Org")).toEqual({ City: ["Saved earlier"] });
  });
});

describe("customFormsQuery", () => {
  const saved = [{ objectId: "form-1", name: "Saved earlier" }];
  const formsReadFails = () =>
    customMultiParamQueryService.mockImplementation((model, { typeOfForm }) =>
      typeOfForm === "Custom" ? Promise.reject(new Error("forms refused")) : Promise.resolve([])
    );

  it("fails when the forms cannot be read, and keeps the forms saved before", async () => {
    await storeData(saved, "customForms");
    formsReadFails();

    await expect(customFormsQuery("Test Org")).rejects.toThrow("forms refused");
    expect(await getData("customForms")).toEqual(saved);
  });

  it("fails the whole offline download when the forms cannot be read", async () => {
    formsReadFails();

    await expect(populateCache({ organization: "Test Org" })).rejects.toThrow("forms refused");
  });

  it("saves the forms that are active", async () => {
    const active = { objectId: "form-2", name: "Active" };
    customMultiParamQueryService.mockResolvedValue([active, { name: "Old", active: "false" }]);

    expect(await customFormsQuery("Test Org")).toEqual([active]);
    expect(await getData("customForms")).toEqual([active]);
  });

  it("uses the saved forms without a connection", async () => {
    await storeData(saved, "customForms");
    checkOnlineStatus.mockResolvedValue(false);

    expect(await customFormsQuery("Test Org")).toEqual(saved);
  });
});

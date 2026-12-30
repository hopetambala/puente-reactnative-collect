/**
 * Editing a resident who may already have a photo. The form, the update service
 * and the Parse SDK are real; only the requests to the server are stubbed, so
 * these tests assert what the server is asked to store.
 */
import { AlertContext } from "@app/context/alert.context";
import IdentificationForm from "@app/domains/DataCollection/Forms/IdentificationForm";
import I18n from "@modules/i18n";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Parse } from "parse/react-native";
import React from "react";

jest.mock("@app/environment", () => ({ TEST_MODE: true }), { virtual: true });
jest.mock("@modules/cached-resources");
jest.mock("@modules/async-storage", () => ({
  getData: jest.fn(async (key) =>
    key === "currentUser" ? { objectId: "user-1", firstname: "Ada", lastname: "Lee" } : null
  ),
  storeData: jest.fn(),
}));

// The shared mock has no way to answer a question. photoField.unit.test.js
// covers the real photo question and the value it puts on the form.
jest.mock("@impacto-design-system/Extensions", () => {
  // eslint-disable-next-line global-require
  const { TextInput } = require("react-native");
  return {
    ErrorPicker: () => null,
    YupValidationPicker: () => undefined,
    PaperInputPicker: ({ data, formikProps }) => (
      <TextInput
        testID={`field-${data.formikKey}`}
        value={String(formikProps.values[data.formikKey] ?? "")}
        onChangeText={(value) => formikProps.setFieldValue(data.formikKey, value)}
      />
    ),
  };
});

const PHOTO = "data:image/jpg;base64,bmV3IHBob3Rv";
const STORED = { name: "1_memberProfPic.png", url: "https://files.test/1_memberProfPic.png" };
const RESIDENT = {
  objectId: "resident-1",
  fname: "Maria",
  lname: "Perez",
  dob: "05/15/1990",
  picture: { __type: "File", name: "old.png", url: "https://files.test/old.png" },
};

const { CoreManager } = Parse;
const saveBase64 = jest.fn();
const run = jest.fn();
const goBack = jest.fn();
const alert = jest.fn();
const alertContext = { alert };

const save = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId("formSubmit"));
  });
};
const updatesSent = () =>
  run.mock.calls.filter(([name]) => name === "updateObject").map(([, params]) => params);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  saveBase64.mockResolvedValue(STORED);
  run.mockResolvedValue({});
  CoreManager.setFileController({ saveFile: jest.fn(), saveBase64, download: jest.fn() });
  CoreManager.setCloudController({ run, getJobsData: jest.fn(), startJob: jest.fn() });

  render(
    <AlertContext.Provider value={alertContext}>
      <IdentificationForm
        navigation={{ goBack }}
        surveyingUser="Ada Lee"
        surveyingOrganization="Test Org"
        editMode
        existingRecord={RESIDENT}
      />
    </AlertContext.Provider>
  );
  await act(async () => {});
});

afterEach(() => jest.restoreAllMocks());

it("saves a photo added while editing where the resident's photo is kept", async () => {
  fireEvent.changeText(screen.getByTestId("field-photoFile"), PHOTO);
  await save();

  await waitFor(() => expect(goBack).toHaveBeenCalled());
  expect(saveBase64.mock.calls[0][1]).toMatchObject({ base64: "bmV3IHBob3Rv", type: "image/jpg" });
  const [{ parseClassID, localObject }] = updatesSent();
  expect(parseClassID).toBe("resident-1");
  expect(localObject).toMatchObject({ fname: "Maria", picture: { __type: "File", ...STORED } });
  expect(localObject).not.toHaveProperty("photoFile");
});

it("leaves the resident's photo alone when no photo was added", async () => {
  fireEvent.changeText(screen.getByTestId("field-fname"), "Marta");
  await save();

  await waitFor(() => expect(goBack).toHaveBeenCalled());
  expect(saveBase64).not.toHaveBeenCalled();
  const [{ localObject }] = updatesSent();
  expect(localObject.fname).toBe("Marta");
  expect(localObject).not.toHaveProperty("picture");
  expect(localObject).not.toHaveProperty("photoFile");
});

it("keeps the form open with the photo on it when the photo cannot be uploaded", async () => {
  saveBase64.mockRejectedValue(new Parse.Error(100, "XMLHttpRequest failed"));
  fireEvent.changeText(screen.getByTestId("field-photoFile"), PHOTO);
  await save();

  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(alert.mock.calls[0][0]).toBe(I18n.t("submissionError.error"));
  expect(updatesSent()).toEqual([]);
  expect(goBack).not.toHaveBeenCalled();
  expect(screen.getByTestId("field-photoFile").props.value).toBe(PHOTO);
});

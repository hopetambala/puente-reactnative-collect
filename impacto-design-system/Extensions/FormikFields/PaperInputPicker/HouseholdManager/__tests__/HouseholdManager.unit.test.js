import HouseholdManager from "@impacto-design-system/Extensions/FormikFields/PaperInputPicker/HouseholdManager";
import { postHousehold } from "@modules/cached-resources";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

jest.mock("@modules/cached-resources", () => ({ postHousehold: jest.fn() }));
jest.mock("@modules/i18n", () => ({ t: (key) => key }));
jest.mock("@impacto-design-system/Extensions/ResidentIdSearchbar", () => () => null);
// The shared paper mock has no radio buttons, and its Button and Text cannot be found by their text.
jest.mock("react-native-paper", () => {
  /* eslint-disable global-require */
  const { createElement } = require("react");
  const { Text } = require("react-native");
  let choose;
  return {
    ...jest.requireActual("../../../../../../__mocks__/react-native-paper"),
    Button: ({ children, disabled, onPress }) =>
      createElement(Text, { onPress: disabled ? undefined : onPress }, children),
    Text,
    RadioButton: {
      Group: ({ children, onValueChange }) => {
        choose = onValueChange;
        return children;
      },
      Item: ({ label, value, disabled }) =>
        createElement(Text, { onPress: disabled ? undefined : () => choose(value) }, label),
    },
  };
});

const success = "householdManager.successCreateHousehold";

const pressCreate = async () => {
  const setFieldValue = jest.fn();
  const setStatus = jest.fn();
  const screen = render(
    <HouseholdManager
      formikKey="householdId"
      formikProps={{ setFieldValue, setStatus, handleBlur: jest.fn(), handleChange: jest.fn(), errors: {} }}
      values={{}}
    />
  );
  fireEvent.press(screen.getByText("householdManager.createHousehold"));
  fireEvent.press(await screen.findByText("householdManager.household"));
  return { ...screen, setFieldValue, setStatus };
};

describe("creating a household", () => {
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("is announced only once the household exists", async () => {
    let finish;
    postHousehold.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

    const { queryByText, findByText, setFieldValue } = await pressCreate();
    expect(queryByText(success)).toBeNull();

    finish("h1");
    await findByText(success);
    expect(setFieldValue).toHaveBeenCalledWith("householdId", "h1");
  });

  // Saved before the household has an id, the resident goes up without one.
  it.each([["succeeds", () => Promise.resolve("h1")], ["fails", () => Promise.reject(new Error("refused"))]])(
    "holds back saving the resident until it %s",
    async (_, answer) => {
      let finish;
      postHousehold.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

      const { setStatus } = await pressCreate();
      expect(setStatus).toHaveBeenLastCalledWith({ creatingHousehold: true });

      finish(answer());
      await waitFor(() => expect(setStatus).toHaveBeenLastCalledWith({ creatingHousehold: false }));
    }
  );

  // Otherwise the household still arrives, after they have chosen something else.
  it.each(["householdManager.doNothing", "householdManager.linkIndividual"])(
    "cannot be swapped for %s until it is finished",
    async (other) => {
      let finish;
      postHousehold.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

      const { getByText, findByText } = await pressCreate();
      fireEvent.press(getByText(other));

      getByText(other);
      finish("h1");
      await findByText(success);
    }
  );

  it("can be tried again after it fails", async () => {
    postHousehold.mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce("h1");

    const { queryByText, getByText, findByText } = await pressCreate();
    await waitFor(() => expect(global.alert).toHaveBeenCalledWith("submissionError.error"));
    expect(queryByText(success)).toBeNull();

    fireEvent.press(getByText("householdManager.household"));
    await findByText(success);
  });
});

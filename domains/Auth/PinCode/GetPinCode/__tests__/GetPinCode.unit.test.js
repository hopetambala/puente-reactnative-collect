import GetPinCode from "@app/domains/Auth/PinCode/GetPinCode";
import { retrieveSignInFunction } from "@app/services/parse/auth";
import { populateCache } from "@modules/cached-resources";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

jest.mock("@app/services/parse/auth", () => ({ retrieveSignInFunction: jest.fn() }));
jest.mock("@modules/cached-resources", () => ({ populateCache: jest.fn() }));
jest.mock("@modules/offline", () => jest.fn(() => Promise.resolve(true)));
jest.mock("@modules/i18n", () => ({ t: (key) => key }));
jest.mock("@modules/async-storage", () => ({
  deleteData: jest.fn(),
  getData: jest.fn((key) =>
    Promise.resolve(
      key === "pincode" ? "" : { username: "tester", credentials: { password: "made-up" } }
    )
  ),
}));
jest.mock("@impacto-design-system/Extensions/FormikFields/FormInput", () => () => null);

it("signs in even when the lists cannot be downloaded, and handles that failure", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("forms refused");
  retrieveSignInFunction.mockResolvedValue({ organization: "Test Org" });
  populateCache.mockRejectedValue(failure);
  const navigation = { navigate: jest.fn() };
  const screen = render(<GetPinCode navigation={navigation} />);

  await act(async () => {
    fireEvent.press(screen.UNSAFE_getByType("button"));
  });

  await waitFor(() => expect(populateCache).toHaveBeenCalled());
  expect(navigation.navigate.mock.calls).toEqual([["Root"]]);
  // eslint-disable-next-line no-console
  await waitFor(() => expect(console.error).toHaveBeenCalledWith(expect.any(String), failure));
  // eslint-disable-next-line no-console
  console.error.mockRestore();
});

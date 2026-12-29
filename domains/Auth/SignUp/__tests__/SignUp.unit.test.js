import SignUp from "@app/domains/Auth/SignUp";
import { UserContext } from "@context/auth.context";
import { loadSelectableOrganizations } from "@modules/organization";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

jest.mock("@modules/i18n", () => ({ t: (key) => key }));
jest.mock("@modules/organization", () => ({ loadSelectableOrganizations: jest.fn() }));
jest.mock("@impacto-design-system/Extensions/TermsModal", () => () => null);
jest.mock("@context/auth.context", () => ({
  // eslint-disable-next-line global-require
  UserContext: require("react").createContext({}),
}));

const renderSignUp = () =>
  render(
    <UserContext.Provider value={{ register: jest.fn() }}>
      <SignUp navigation={{ navigate: jest.fn(), dispatch: jest.fn() }} />
    </UserContext.Provider>
  );

// Organization is the last field and starts out behind the keyboard, so an
// end-to-end flow has to scroll to it by a handle that does not depend on the
// language or on which of the field's two forms is showing.
describe("SignUp organization field", () => {
  it("is reachable by id and suggests organizations", async () => {
    loadSelectableOrganizations.mockResolvedValue(["Puente", "DRMT"]);
    const { getByTestId, findByLabelText, findByPlaceholderText } = renderSignUp();

    // The autocomplete replaces the free-text field once the list has loaded.
    await findByPlaceholderText("signUp.organization");
    fireEvent.changeText(getByTestId("signup-organization"), "Pu");

    expect(await findByLabelText("Puente")).toBeTruthy();
  });

  it("keeps the same id when the list cannot be loaded and it takes free text", async () => {
    loadSelectableOrganizations.mockResolvedValue([]);
    const { findByTestId } = renderSignUp();

    expect(await findByTestId("signup-organization")).toBeTruthy();
  });
});

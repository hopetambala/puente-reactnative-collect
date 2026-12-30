import { act, renderHook } from "@testing-library/react-native";
import { useContext } from "react";
import { Keyboard } from "react-native";

const { AlertContext, AlertContextProvider } = jest.requireActual("../alert.context");

const setup = () =>
  renderHook(() => useContext(AlertContext), { wrapper: AlertContextProvider }).result;

describe("AlertContext", () => {
  it("shows a message as a success unless told it is an error", () => {
    const result = setup();

    act(() => result.current.alert("Saved"));
    expect(result.current).toMatchObject({ visible: true, message: "Saved", tone: "success" });

    act(() => result.current.alert("Not saved", { tone: "error" }));
    expect(result.current).toMatchObject({ visible: true, message: "Not saved", tone: "error" });
  });

  // Without this, a second failure while the first is still up looks like nothing.
  it("gives a repeated message a new id, so it is shown again", () => {
    const result = setup();

    act(() => result.current.alert("Not saved", { tone: "error" }));
    const first = result.current.id;
    act(() => result.current.alert("Not saved", { tone: "error" }));

    expect(result.current.id).not.toBe(first);
  });

  // Forms let Save be pressed with the keyboard up, and the keyboard covers the
  // bottom of the screen, where the message is.
  it("closes the keyboard, which would hide the message", () => {
    const dismissKeyboard = jest.spyOn(Keyboard, "dismiss");
    const result = setup();

    act(() => result.current.alert("Not saved", { tone: "error" }));

    expect(dismissKeyboard).toHaveBeenCalledTimes(1);
  });

  it("stays closed when dismissed twice", () => {
    const result = setup();

    act(() => result.current.alert("Saved"));
    act(() => result.current.dismiss());
    act(() => result.current.dismiss());

    expect(result.current.visible).toBe(false);
  });
});

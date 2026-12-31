import Button from "@impacto-design-system/Base/Button";
import { render } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";

// The real button: "react-native-paper" itself is always mapped to a mock, which
// has no layout to check.
jest.mock("react-native-paper", () =>
  jest.requireActual("react-native-paper/lib/commonjs")
);

// Paper only responds inside the box's padding, so padding on the box leaves an
// edge that looks like the button and ignores taps.
it("responds to taps over its whole coloured area", () => {
  const { getByTestId } = render(
    <Button buttonText="Save" testID="save" onPress={jest.fn()} />
  );

  const box = StyleSheet.flatten(getByTestId("save-container").props.style);
  const padded = Object.keys(box).filter((key) => key.startsWith("padding"));

  expect(padded).toEqual([]);
});

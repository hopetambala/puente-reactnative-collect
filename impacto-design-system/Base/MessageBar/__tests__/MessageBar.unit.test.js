/**
 * MessageBar - Unit Tests
 *
 * Save and error messages never appeared on iOS: each was an absolutely
 * positioned Snackbar inside a glass box with `overflow: "hidden"` and no height
 * of its own, so all of it was clipped away. Un-clipped, it was white text on a
 * transparent background.
 */
import { createTheme } from "@modules/theme";
import { render } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";

import MessageBar from "..";

let mockTheme;
const mockSnackbar = jest.fn();
jest.mock("react-native-paper", () => ({
  ...jest.requireActual("react-native-paper"),
  Snackbar: (props) => {
    mockSnackbar(props);
    return props.visible ? props.children : null;
  },
  useTheme: () => mockTheme,
}));

// The real token values: the shared mock invents its own, which would make a
// contrast check meaningless.
jest.mock("@modules/theme/tokens", () => {
  // Read, not imported: the package is ES modules, which jest does not transform.
  const { readFileSync } = jest.requireActual("fs");
  return {
    getTokens: (mode) =>
      Object.fromEntries(
        [
          ...readFileSync(
            `node_modules/style-dictionary-dlite-tokens/dist/rn/puente/default/${mode}.js`,
            "utf8"
          ).matchAll(/(\w+)["']?\s*:\s*["'](#[0-9a-f]{6})["']/gi),
        ].map(([, name, value]) => [name, value])
      ),
  };
});

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const show = (props) => {
  mockSnackbar.mockClear();
  const screen = render(
    <MessageBar visible onDismiss={jest.fn()} {...props}>
      Saved
    </MessageBar>
  );
  return { ...screen, snackbar: mockSnackbar.mock.calls[0][0] };
};

describe("MessageBar", () => {
  it.each([
    ["light", "success"],
    ["light", "error"],
    ["dark", "success"],
    ["dark", "error"],
  ])("is readable in the %s theme (%s)", (mode, tone) => {
    mockTheme = createTheme(mode);
    const { getByText, snackbar } = show({ tone });

    const background = StyleSheet.flatten(snackbar.style).backgroundColor;
    const { color } = StyleSheet.flatten(getByText("Saved").props.style);

    // A solid colour, not glass: whatever is behind must not show through.
    expect(background).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("is not wrapped in anything that could clip it", () => {
    mockTheme = createTheme("light");
    const { toJSON } = show({ tone: "error" });

    expect(toJSON().type).toBe("Text");
  });

  it("sits above whatever the caller says is at the bottom of the screen", () => {
    mockTheme = createTheme("light");
    const { snackbar } = show({ bottomOffset: 108 });

    expect(StyleSheet.flatten(snackbar.wrapperStyle).bottom).toBe(108);
  });

  it("leaves an error up longer than a success", () => {
    mockTheme = createTheme("light");

    expect(show({ tone: "error" }).snackbar.duration).toBeGreaterThan(
      show({ tone: "success" }).snackbar.duration
    );
  });
});

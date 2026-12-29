import { CoachmarkOverlay } from "@app/domains/HomeScreen/components/CoachmarkOverlay";
import { render } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";

jest.mock("@modules/i18n", () => ({ t: (key) => key }));
jest.mock("@modules/settings", () => ({
  getHasSeenCoachmark: jest.fn().mockResolvedValue(false),
  getHasSeenCoachmarks: jest.fn().mockResolvedValue(false),
  setHasSeenCoachmark: jest.fn().mockResolvedValue(undefined),
  setHasSeenCoachmarks: jest.fn().mockResolvedValue(undefined),
}));

// The global stub renders Animated.View as its bare children, which would drop
// the backdrop this file is about. Render a real View instead.
jest.mock("react-native-reanimated", () => {
  // eslint-disable-next-line global-require
  const { View } = require("react-native");
  const animation = { duration: () => animation };
  return { __esModule: true, default: { View }, FadeIn: animation, FadeOut: animation };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

const tip = { icon: "bar-chart-outline", title: "Tip title", description: "Tip body" };

/** The nearest ancestor of the tip that dims the screen behind it. */
const backdropOf = (node) => {
  let current = node;
  while (current) {
    const { backgroundColor, flex } = StyleSheet.flatten(current.props.style) || {};
    if (flex === 1 && /^rgba/.test(backgroundColor || "")) return current;
    current = current.parent;
  }
  return null;
};

// iOS treats an untagged full-screen dimming view as modal and remembers that
// verdict on the native view. React Native then recycles the view, and wherever
// it lands next it hides every sibling from VoiceOver. The consent screen went
// missing that way on fresh installs. Declaring the backdrop modal gives React
// Native a value to reset before the view is reused.
describe("CoachmarkOverlay backdrop", () => {
  it.each([
    ["a single tip", { seenKey: "home", ...tip }],
    ["a sequence of tips", { steps: [tip, tip] }],
  ])("declares itself modal to assistive technology for %s", async (_mode, props) => {
    const { findByLabelText } = render(<CoachmarkOverlay {...props} />);

    const backdrop = backdropOf(await findByLabelText("coachmarks.gotIt"));

    expect(backdrop).not.toBeNull();
    expect(backdrop.props.accessibilityViewIsModal).toBe(true);
  });
});

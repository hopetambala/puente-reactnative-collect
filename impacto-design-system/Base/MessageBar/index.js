import { spacing, typography } from "@modules/theme";
import { MOTION_TOKENS } from "@modules/utils/animations";
import React from "react";
import { Text } from "react-native";
import { Snackbar, useTheme } from "react-native-paper";

/**
 * The one look for a message that comes and goes: Toast, PopupError and
 * PopupSuccess all render this.
 *
 * Do not wrap it in a box of its own. Snackbar positions itself absolutely, so
 * a wrapper has no height, and one with `overflow: "hidden"` (a glass box, say)
 * clips the whole message away on iOS.
 *
 * @param {"success"|"error"} tone
 * @param {number} bottomOffset height of whatever the message must sit above
 */
function MessageBar({
  visible,
  onDismiss,
  tone = "success",
  bottomOffset = 0,
  action,
  children,
}) {
  const { colors } = useTheme();
  const isError = tone === "error";
  // `surface` is white in the light theme and near-black in the dark one, the
  // readable choice on the feedback colours in each. `onPrimary` is white in both.
  const textColor = colors.surface;

  return (
    <Snackbar
      visible={visible}
      onDismiss={onDismiss}
      duration={isError ? MOTION_TOKENS.duration.error : MOTION_TOKENS.duration.dismiss}
      wrapperStyle={{ bottom: bottomOffset, paddingBottom: 0 }}
      style={{
        backgroundColor: isError ? colors.error : colors.success,
        borderRadius: spacing.radiusMedium,
      }}
      action={action && { textColor, ...action }}
    >
      <Text
        style={{
          color: textColor,
          fontSize: typography.label1.fontSize,
          fontWeight: typography.label1.fontWeight,
        }}
      >
        {children}
      </Text>
    </Snackbar>
  );
}

export default MessageBar;

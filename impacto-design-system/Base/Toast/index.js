import MessageBar from "@impacto-design-system/Base/MessageBar";
import React from "react";

function Toast({ text, tone, visible, onClick, onClickLabel, bottomOffset }) {
  return (
    <MessageBar
      visible={visible}
      onDismiss={onClick}
      tone={tone}
      bottomOffset={bottomOffset}
      action={{ label: onClickLabel, onPress: onClick }}
    >
      {text}
    </MessageBar>
  );
}

export default Toast;

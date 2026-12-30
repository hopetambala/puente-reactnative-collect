import MessageBar from "@impacto-design-system/Base/MessageBar";
import I18n from "@modules/i18n";
import React, { useEffect, useState } from "react";

function PopupError({ error, setError, errorMessage }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(error);
  }, [error]);

  const dismissSnackBar = () => {
    setVisible(false);
    setError(false);
  };

  return (
    <MessageBar visible={visible} onDismiss={dismissSnackBar} tone="error">
      {I18n.t(errorMessage)}
    </MessageBar>
  );
}

export default PopupError;

import MessageBar from "@impacto-design-system/Base/MessageBar";
import I18n from "@modules/i18n";
import React, { useEffect, useState } from "react";

function PopupSuccess({ success, setSuccess, submittedForms }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(success);
  }, [success]);

  const dismissSnackBar = () => {
    setVisible(false);
    setSuccess(false);
  };

  return (
    <MessageBar visible={visible} onDismiss={dismissSnackBar}>
      {/* Offline-first copy rule: say where the records actually are. These
          are cached on the device, not confirmed on the server. */}
      {I18n.t("global.recordsStoredOnDevice", { count: submittedForms })}
    </MessageBar>
  );
}

export default PopupSuccess;

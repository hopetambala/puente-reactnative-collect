import I18n from "@modules/i18n";
import checkOnlineStatus from "@modules/offline";
import { countQueuedForms } from "@modules/offline/queue";
import { Alert } from "react-native";

/**
 * Confirms before logging out; blocks it outright while offline.
 *
 * Offline login is permanently disabled (context/auth.context.js:75-82), so
 * logging out without a connection would strand the promotor -- they could
 * not get back in until reconnecting, even though queued records stay safe
 * on disk. A warning-then-allow dialog still let them do it anyway, so this
 * is a hard block with an explanatory alert instead. There is a logout entry
 * point in both SettingsHome and SupportHome; both must route through here,
 * or the stranding path stays reachable.
 */
export const confirmLogout = async (logOut) => {
  const [online, unsyncedCount] = await Promise.all([
    checkOnlineStatus(),
    countQueuedForms(),
  ]);

  if (!online) {
    const message = [I18n.t("accountSettings.logoutBlockedOfflineMessage")];
    if (unsyncedCount > 0) {
      message.push(
        I18n.t("accountSettings.logoutUnsyncedWarning", { count: unsyncedCount })
      );
    }
    Alert.alert(
      I18n.t("accountSettings.logoutBlockedOfflineTitle"),
      message.join("\n\n"),
      [{ text: I18n.t("global.ok") }],
      { cancelable: true }
    );
    return;
  }

  const message = [I18n.t("accountSettings.logoutMessage")];
  if (unsyncedCount > 0) {
    message.push(
      I18n.t("accountSettings.logoutUnsyncedWarning", { count: unsyncedCount })
    );
  }

  Alert.alert(
    I18n.t("accountSettings.logoutTitle"),
    message.join("\n\n"),
    [
      { text: I18n.t("global.cancel"), style: "cancel" },
      {
        text: I18n.t("accountSettings.logoutConfirm"),
        style: "destructive",
        onPress: logOut,
      },
    ],
    { cancelable: true }
  );
};

export default confirmLogout;

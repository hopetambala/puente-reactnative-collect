import I18n from "@modules/i18n";

/** What to tell a surveyor whose record was kept on the phone. */
const savedOfflineMessage = (record) =>
  record?.sessionExpired
    ? `${I18n.t("offlineSync.stillOnDevice")} ${I18n.t("header.sessionExpired")}`
    : I18n.t("forms.savedOffline");

export default savedOfflineMessage;

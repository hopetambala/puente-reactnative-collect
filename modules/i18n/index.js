import * as Localization from "expo-localization";
import { I18n } from "i18n-js";

import english from "./english/en.json";
import haitian from "./kreyol/hk.json";
import spanish from "./spanish/es.json";

const i18n = new I18n({
  en: english,
  es: spanish,
  hk: haitian,
});

// Phones call Haitian Creole "ht"; the app files it under "hk". The key stays
// "hk" because that is what phones already have saved as the chosen language.
const APP_LANGUAGE = { ht: "hk" };

// Set locale from device settings, with fallback
const locales = Localization.getLocales();
const deviceLanguage = locales && locales[0] ? locales[0].languageCode : "en";
i18n.locale = APP_LANGUAGE[deviceLanguage] || deviceLanguage;
i18n.enableFallback = true;
i18n.defaultLocale = "en";

export default i18n;

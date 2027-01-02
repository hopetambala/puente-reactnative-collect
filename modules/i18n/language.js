import { getData, storeData } from "@modules/async-storage";

import I18n from "./index";

const CHOSEN_LANGUAGE_KEY = "locale";

/**
 * Put the app in the language someone chose on this phone, if they chose one.
 * Otherwise it stays in the phone's own language.
 *
 * Runs before the first screen shows, because text already on screen does not
 * change. Never rejects: an unreadable choice must not stop the app opening.
 */
async function applySavedLanguage() {
  try {
    const chosen = await getData(CHOSEN_LANGUAGE_KEY);
    if (chosen) I18n.locale = chosen;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("applySavedLanguage: could not read the language", error);
  }
}

/**
 * Change the app's language and keep it for the next time the app opens. Every
 * screen that offers a language uses this, so no choice is lost.
 */
async function chooseLanguage(language) {
  I18n.locale = language;
  try {
    await storeData(language, CHOSEN_LANGUAGE_KEY);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error("chooseLanguage: could not save the language", error);
  }
}

export { applySavedLanguage, chooseLanguage };

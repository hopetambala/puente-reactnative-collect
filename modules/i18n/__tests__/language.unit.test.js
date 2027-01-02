/**
 * Someone who chose Kreyòl or Español must get it back the next time they open
 * the app. The choice was saved by the Settings screen only, and read by the
 * sign-in screen only, so anyone already signed in was back in the phone's
 * language (English, on most phones) after closing the app.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGetLocales = jest.fn();
jest.mock('expo-localization', () => ({ getLocales: () => mockGetLocales() }));

/** The app as it starts on a phone set to this language. */
const openApp = (phoneLanguage) => {
  mockGetLocales.mockReturnValue(phoneLanguage ? [{ languageCode: phoneLanguage }] : []);
  let app;
  jest.isolateModules(() => {
    /* eslint-disable global-require */
    const i18n = require('@modules/i18n').default;
    const storage = require('@react-native-async-storage/async-storage');
    app = { i18n, storage, ...require('@modules/i18n/language') };
    /* eslint-enable global-require */
  });
  return app;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("a phone's own language", () => {
  it.each([
    ['es', 'es'],
    ['en', 'en'],
    // Phones call Haitian Creole "ht". The app files it under "hk", and looked
    // for "ht", found nothing, and showed English.
    ['ht', 'hk'],
  ])('opens a phone set to "%s" in "%s"', (phone, shown) => {
    expect(openApp(phone).i18n.locale).toBe(shown);
  });

  it('reads Kreyòl on a phone set to Haitian Creole', () => {
    expect(openApp('ht').i18n.t('global.no')).toBe('Non');
  });

  it('opens in English when the phone reports no language', () => {
    expect(openApp(null).i18n.locale).toBe('en');
  });
});

describe('the language someone chose', () => {
  it.each([
    ['hk', 'en'],
    ['es', 'en'],
    // English chosen on a Spanish phone is a choice like any other.
    ['en', 'es'],
  ])('keeps "%s" after the app is closed, on a phone set to "%s"', async (chosen, phone) => {
    await openApp(phone).chooseLanguage(chosen);

    const reopened = openApp(phone);
    await reopened.applySavedLanguage();

    expect(reopened.i18n.locale).toBe(chosen);
  });

  it("follows the phone's language until someone chooses", async () => {
    const app = openApp('es');
    await app.applySavedLanguage();

    expect(app.i18n.locale).toBe('es');
  });

  it('changes the app at once, without waiting for the save', () => {
    const app = openApp('en');
    app.chooseLanguage('hk');

    expect(app.i18n.locale).toBe('hk');
  });

  it('still opens the app when the saved language cannot be read', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const app = openApp('es');
    app.storage.getItem.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(app.applySavedLanguage()).resolves.toBeUndefined();
    expect(app.i18n.locale).toBe('es');
  });

  it('still changes the language when it cannot be saved', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const app = openApp('en');
    app.storage.setItem.mockRejectedValueOnce(new Error('storage full'));

    await expect(app.chooseLanguage('es')).resolves.toBeUndefined();
    expect(app.i18n.locale).toBe('es');
  });
});

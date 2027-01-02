import useCachedResources from '@modules/cached-resources/useCachedResources';
import I18n from '@modules/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';

jest.mock('expo-splash-screen', () => ({ hideAsync: jest.fn() }));

// App.js shows nothing until this hook says it is ready. Text already on screen
// does not change language, so the choice has to be in place before that.
describe('useCachedResources', () => {
  const original = I18n.locale;
  afterEach(async () => {
    I18n.locale = original;
    await AsyncStorage.clear();
  });

  it('puts the app in the chosen language before the first screen shows', async () => {
    await AsyncStorage.setItem('locale', JSON.stringify('hk'));
    const languageOnEachRender = [];

    const { result } = renderHook(() => {
      const ready = useCachedResources();
      if (ready) languageOnEachRender.push(I18n.locale);
      return ready;
    });
    expect(result.current).toBe(false);

    await waitFor(() => expect(result.current).toBe(true));
    expect(languageOnEachRender[0]).toBe('hk');
  });
});

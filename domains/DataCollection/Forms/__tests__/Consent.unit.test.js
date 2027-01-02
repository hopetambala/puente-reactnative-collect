/**
 * Consent is asked for before every form, and each record keeps the time the
 * person agreed.
 *
 * It used to be asked once per visit to this screen. Saving a resident and then
 * opening a suggested form, for the same person or the next one, went straight
 * to the questions, and nothing in the record showed that anyone had agreed.
 */

import { AlertContext } from '@app/context/alert.context';
import { UserContext } from '@app/context/auth.context';
import DataCollectionFormsScreen from '@app/domains/DataCollection/screens/DataCollectionFormsScreen';
import FindRecordsFormsScreen from '@app/domains/FindRecords/FindRecordsFormsScreen';
import { postIdentificationForm, postSupplementaryForm } from '@modules/cached-resources';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

// The shared mock's Text cannot be found by what it says.
jest.mock('react-native-paper', () => ({
  ...jest.requireActual('@app/__mocks__/react-native-paper'),
  // eslint-disable-next-line global-require
  Text: require('react-native').Text,
}));
jest.mock('@modules/i18n', () => ({ t: (key) => key }));
jest.mock('@modules/offline', () => jest.fn().mockResolvedValue(true));
jest.mock('@modules/cached-resources', () => ({
  invalidateResidentCache: jest.fn(),
  postIdentificationForm: jest.fn(),
  postSupplementaryForm: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  // eslint-disable-next-line global-require
  useFocusEffect: (effect) => require('react').useEffect(effect, [effect]),
}));
jest.mock('@app/assets/graphics/static/Submission-Page-Icon.svg', () => () => null);
jest.mock('@impacto-design-system/Extensions/TermsModal', () => () => null);
jest.mock('@impacto-design-system/Extensions/ResidentIdSearchbar', () => () => null);
jest.mock('@impacto-design-system/Extensions/FormikFields/PaperInputPicker', () => ({ data, formikProps }) => {
  // eslint-disable-next-line global-require
  const { createElement } = require('react');
  // eslint-disable-next-line global-require
  const { TextInput } = require('react-native');
  return createElement(TextInput, {
    testID: `field-${data.formikKey}`,
    onChangeText: (value) => formikProps.setFieldValue(data.formikKey, value),
  });
});
jest.mock('@impacto-design-system/Extensions/FormikFields/ErrorPicker', () => () => null);
jest.mock('@impacto-design-system/Extensions/FormikFields/YupValidation', () => () => null);
jest.mock('@impacto-design-system/Cards/ModernCard', () => ({ children, onPress }) => {
  // eslint-disable-next-line global-require
  const { createElement } = require('react');
  // eslint-disable-next-line global-require
  const { TouchableOpacity } = require('react-native');
  return createElement(TouchableOpacity, { onPress }, children);
});

const resident = { objectId: 'resident-1', fname: 'Ana' };
const custom = (objectId, name) => ({
  objectId, name, customForm: true, fields: [{ formikKey: 'answer', fieldType: 'input' }],
});
const suggested = [
  { tag: 'id', name: 'Suggested resident' },
  { tag: 'vitals', name: 'Suggested vitals' },
  custom('custom-1', 'Suggested custom one'),
  custom('custom-2', 'Suggested custom two'),
];

const NOON = new Date('2027-01-01T12:00:00.000Z');
const minutesLater = (minutes) => new Date(NOON.getTime() + minutes * 60000);

beforeEach(async () => {
  // Only the clock is set by hand; everything that waits still really waits.
  jest.useFakeTimers({
    now: NOON,
    doNotFake: [
      'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate',
      'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
    ],
  });
  postIdentificationForm.mockReset().mockResolvedValue(resident);
  postSupplementaryForm.mockReset().mockResolvedValue({ objectId: 'form-1' });
  await AsyncStorage.setItem('currentUser', JSON.stringify({
    objectId: 'user-1', firstname: 'Test', lastname: 'User', organization: 'Test Org',
  }));
  await AsyncStorage.setItem('pinnedForms', JSON.stringify(suggested));
});
afterEach(async () => {
  jest.useRealTimers();
  await AsyncStorage.clear();
});

describe.each([
  ['Data Collection', DataCollectionFormsScreen],
  ['Find Records', FindRecordsFormsScreen],
])('consent in %s', (_tab, FormsScreen) => {
  const open = async (params) => {
    const screen = render(
      <AlertContext.Provider value={{ alert: jest.fn() }}>
        <UserContext.Provider value={{ user: {} }}>
          <FormsScreen navigation={{ navigate: jest.fn() }} route={{ params }} />
        </UserContext.Provider>
      </AlertContext.Provider>
    );
    await act(async () => {});
    return {
      ...screen,
      isAskingForConsent: () => screen.queryByTestId('gdpr-consent-row') !== null,
      isShowingForm: () => screen.queryByTestId('formSubmit') !== null,
      agree: async () => {
        fireEvent.press(screen.getByTestId('gdpr-consent-row'));
        fireEvent.press(screen.getByTestId('gdpr-continue-button'));
        await act(async () => {});
      },
      save: async () => {
        fireEvent.press(screen.getByTestId('formSubmit'));
        await waitFor(() => screen.getByText('forms.suggestedForms'));
      },
      openSuggested: async (name) => {
        fireEvent.press(screen.getByText(name));
        await act(async () => {});
      },
    };
  };
  const sent = (post) => post.mock.calls.at(-1)[0].localObject;

  it.each([
    ['a resident', { formTag: 'id' }],
    ['vitals', { formTag: 'vitals', surveyee: resident }],
    ['environmental health', { formTag: 'env', surveyee: resident }],
    ['a medical evaluation', { formTag: 'med-eval', surveyee: resident }],
    ['a custom form', { formTag: 'custom', customForm: custom('custom-1', 'One'), surveyee: resident }],
  ])('asks before %s, and saves when the person agreed', async (_form, params) => {
    const screen = await open(params);
    expect(screen.isAskingForConsent()).toBe(true);
    expect(screen.isShowingForm()).toBe(false);

    await screen.agree();
    expect(screen.isAskingForConsent()).toBe(false);
    jest.setSystemTime(minutesLater(20)); // the questions take a while
    await screen.save();

    const post = params.formTag === 'id' ? postIdentificationForm : postSupplementaryForm;
    expect(sent(post).consentGivenAt).toBe(NOON.toISOString());
  });

  it.each(suggested.map(({ name }) => [name]))(
    'asks again when "%s" is opened after saving a resident',
    async (next) => {
      const screen = await open({ formTag: 'id' });
      await screen.agree();
      await screen.save();
      expect(screen.isAskingForConsent()).toBe(false); // nothing to agree to yet

      await screen.openSuggested(next);
      expect(screen.isAskingForConsent()).toBe(true);
      expect(screen.isShowingForm()).toBe(false);
    }
  );

  it('asks for each custom form, and gives each record its own time', async () => {
    const screen = await open({ formTag: 'custom', customForm: custom('custom-1', 'One'), surveyee: resident });
    await screen.agree();
    await screen.save();

    await screen.openSuggested('Suggested custom two');
    jest.setSystemTime(minutesLater(30));
    await screen.agree();
    await screen.save();

    expect(sent(postSupplementaryForm).formSpecificationsId).toBe('custom-2');
    expect(sent(postSupplementaryForm).consentGivenAt).toBe(minutesLater(30).toISOString());
  });

  // `fields` is what Manage and the exports show as the person's answers.
  it('does not file consent among the answers of a custom form', async () => {
    const screen = await open({ formTag: 'custom', customForm: custom('custom-1', 'One'), surveyee: resident });
    await screen.agree();
    fireEvent.changeText(screen.getByTestId('field-answer'), 'yes');
    await screen.save();

    const titles = sent(postSupplementaryForm).fields.map(({ title }) => title);
    expect(titles).toContain('answer');
    expect(titles).not.toContain('consentGivenAt');
  });
});

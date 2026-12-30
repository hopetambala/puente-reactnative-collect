/**
 * Blood pressure left blank, or cleared, on the Vitals form.
 *
 * Bug: a Vitals form saved without a blood pressure stored "00/00", which reads
 * as a measurement nobody took.
 *
 * These use the real Vitals inputs, so typing and clearing go through Formik.
 */
import SupplementaryForm from '@app/domains/DataCollection/Forms/SupplementaryForm/index';
import { updateObjectInClass } from '@app/services/parse/crud';
import { AlertContextProvider } from '@context/alert.context';
import { postSupplementaryForm } from '@modules/cached-resources';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

jest.unmock('@impacto-design-system/Extensions/FormikFields/PaperInputPicker');
jest.mock('@modules/cached-resources');
jest.mock('@app/services/parse/crud');
jest.mock('@modules/i18n', () => ({ t: (key) => key }));
jest.mock('@modules/async-storage', () => ({
  getData: jest.fn((key) =>
    Promise.resolve(key === 'currentUser' ? { id: 'user-1', objectId: 'user-1' } : null)),
  storeData: jest.fn(),
}));

const SYSTOLIC = 'vitals.bloodPressure.systolic';
const DIASTOLIC = 'vitals.bloodPressure.diastolic';

const input = (label) =>
  screen.UNSAFE_getAllByProps({ label }).find((node) => node.props.onChangeText);
const type = (label, text) => fireEvent.changeText(input(label), text);

const openForm = (existingRecord) => render(
  <AlertContextProvider>
    <SupplementaryForm
      editMode={!!existingRecord}
      existingRecord={existingRecord}
      selectedForm="vitals"
      setSelectedForm={jest.fn()}
      surveyee={{ objectId: 'resident-1' }}
      surveyingUser="Test User"
      surveyingOrganization="Test Org"
      navigation={{ goBack: jest.fn(), navigate: jest.fn() }}
    />
  </AlertContextProvider>
);

const saveNew = async () => {
  fireEvent.press(screen.getByTestId('formSubmit'));
  await waitFor(() => expect(postSupplementaryForm).toHaveBeenCalledTimes(1));
  return postSupplementaryForm.mock.calls[0][0].localObject;
};

const saveEdit = async () => {
  fireEvent.press(screen.getByTestId('formSubmit'));
  await waitFor(() => expect(updateObjectInClass).toHaveBeenCalledTimes(1));
  return updateObjectInClass.mock.calls[0][2];
};

beforeEach(() => {
  jest.clearAllMocks();
  postSupplementaryForm.mockResolvedValue({});
  updateObjectInClass.mockResolvedValue({});
});

describe('a new Vitals form', () => {
  test('stores no blood pressure when it was left blank', async () => {
    openForm();
    type('vitals.weight', '150');

    const saved = await saveNew();

    expect(saved.weight).toBe('150');
    expect(saved).not.toHaveProperty('bloodPressure');
  });

  test('stores the reading that was entered', async () => {
    openForm();
    type(SYSTOLIC, '120');
    type(DIASTOLIC, '80');

    expect((await saveNew()).bloodPressure).toBe('120/80');
  });
});

describe('editing a Vitals record', () => {
  test('adds no blood pressure when only the weight changed', async () => {
    openForm({ objectId: 'vitals-1', height: '60', weight: '150' });
    type('vitals.weight', '155');

    const saved = await saveEdit();

    expect(saved.weight).toBe('155');
    expect(saved).not.toHaveProperty('bloodPressure');
  });

  test('keeps a stored reading that was not touched', async () => {
    openForm({ objectId: 'vitals-1', weight: '150', bloodPressure: '120/80' });
    type('vitals.weight', '155');

    expect((await saveEdit()).bloodPressure).toBe('120/80');
  });

  // The server only changes the fields it is sent.
  test('sends a blank when a stored reading is cleared', async () => {
    openForm({ objectId: 'vitals-1', weight: '150', bloodPressure: '120/80' });
    type(SYSTOLIC, '');
    type(DIASTOLIC, '');

    expect((await saveEdit()).bloodPressure).toBe('');
  });

  test('opens an old "00/00" as blank and saves it as blank', async () => {
    openForm({ objectId: 'vitals-1', weight: '150', bloodPressure: '00/00' });
    expect(input(SYSTOLIC).props.value).toBe('');
    expect(input(DIASTOLIC).props.value).toBe('');
    type('vitals.weight', '155');

    expect((await saveEdit()).bloodPressure).toBe('');
  });
});

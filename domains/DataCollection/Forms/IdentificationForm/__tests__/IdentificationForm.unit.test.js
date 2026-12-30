/**
 * IdentificationFormWrapper unit test
 * Proves that surveyingOrganization prop is forwarded to PaperInputPicker
 */

import { AlertContext, AlertContextProvider } from '@app/context/alert.context';
import IdentificationFormWrapper from '@app/domains/DataCollection/Forms/IdentificationForm/index';
import { updateObjectInClass } from '@app/services/parse/crud';
import { postIdentificationForm } from '@modules/cached-resources';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

jest.mock('@modules/cached-resources', () => ({
  postIdentificationForm: jest.fn(),
  invalidateResidentCache: jest.fn(),
}));

jest.mock('@app/services/parse/crud', () => ({
  updateObjectInClass: jest.fn(),
}));

jest.mock('@modules/async-storage', () => ({
  getData: jest.fn((key) => {
    if (key === 'currentUser') {
      return Promise.resolve({
        id: 'user-123',
        objectId: 'user-123',
        firstname: 'Admin',
        lastname: 'User',
      });
    }
    return Promise.resolve(null);
  }),
  storeData: jest.fn(),
}));

// Capture received props in a module-level array so the factory can write to it
// without needing an out-of-scope jest.fn reference
const mockCapturedProps = [];

// Override the global Extensions mock to capture what props PaperInputPicker receives
jest.mock('@impacto-design-system/Extensions', () => {
  const noop = () => null;
  return {
    ErrorPicker: noop,
    PaperInputPicker: (props) => {
      mockCapturedProps.push(props);
      return null;
    },
    YupValidationPicker: () => null,
    FormInput: noop,
    FormikFields: noop,
    AssetSearchbar: noop,
    FindResidents: noop,
    Header: noop,
    LanguagePicker: noop,
    ResidentIdSearchbar: noop,
    TabBarIcon: noop,
    TermsModal: noop,
  };
});

// Visible when it has something to say, so a second message cannot hide.
jest.mock('@impacto-design-system/Base', () => {
  // eslint-disable-next-line global-require
  const { createElement: h } = require('react');
  // eslint-disable-next-line global-require
  const { TouchableOpacity, View } = require('react-native');
  return {
    Button: ({ onPress, testID }) => h(TouchableOpacity, { onPress, testID }),
    PopupError: ({ error }) => (error ? h(View, { testID: 'popup-error' }) : null),
  };
});

describe('IdentificationFormWrapper — surveyingOrganization prop forwarding', () => {
  beforeEach(() => {
    mockCapturedProps.length = 0;
  });

  it('passes surveyingOrganization to PaperInputPicker for every input field', () => {
    render(
      <AlertContextProvider>
        <IdentificationFormWrapper
          surveyingOrganization="test-org"
          surveyingUser="Test User"
          scrollViewScroll={false}
          setScrollViewScroll={jest.fn()}
          setSelectedForm={jest.fn()}
          setSurveyee={jest.fn()}
        />
      </AlertContextProvider>
    );

    // PaperInputPicker must have been called at least once
    expect(mockCapturedProps.length).toBeGreaterThan(0);

    // Every call must receive surveyingOrganization="test-org"
    const allReceiveOrg = mockCapturedProps.every(
      (props) => props.surveyingOrganization === 'test-org'
    );

    expect(allReceiveOrg).toBe(true);
  });
});

describe('IdentificationFormWrapper — while a household is being created', () => {
  it('does not let the resident be saved without it', () => {
    mockCapturedProps.length = 0;
    const { queryByTestId } = render(
      <AlertContextProvider>
        <IdentificationFormWrapper setSelectedForm={jest.fn()} setSurveyee={jest.fn()} />
      </AlertContextProvider>
    );
    const setCreating = (creatingHousehold) =>
      act(() => mockCapturedProps[0].formikProps.setStatus({ creatingHousehold }));

    setCreating(true);
    expect(queryByTestId('formSubmit')).toBeNull();
    setCreating(false);
    expect(queryByTestId('formSubmit')).not.toBeNull();
  });
});

describe('IdentificationFormWrapper — editing a resident the server already has', () => {
  const editWithHousehold = async (householdId) => {
    mockCapturedProps.length = 0;
    updateObjectInClass.mockClear().mockResolvedValue({});
    const alert = jest.fn();
    const screen = render(
      <AlertContext.Provider value={{ alert }}>
        <IdentificationFormWrapper
          surveyingOrganization="test-org"
          surveyingUser="Test User"
          editMode
          existingRecord={{ objectId: 'id-1', fname: 'Ana' }}
        />
      </AlertContext.Provider>
    );
    await act(() => mockCapturedProps[0].formikProps.setFieldValue('householdId', householdId));
    fireEvent.press(screen.getByTestId('formSubmit'));
    await waitFor(() => expect(updateObjectInClass).toHaveBeenCalled());
    return { alert, sent: updateObjectInClass.mock.calls[0][2] };
  };

  // Nothing would ever turn that id into the household's real one.
  it('keeps their household, and says so, when the new one is still on the phone', async () => {
    const { alert, sent } = await editWithHousehold('Household-abc');

    expect(sent).toMatchObject({ fname: 'Ana' });
    expect(sent).not.toHaveProperty('householdId');
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(expect.stringMatching(/household was not changed/i)));
  });

  it('saves a household the server has', async () => {
    expect((await editWithHousehold('h1')).sent.householdId).toBe('h1');
  });
});

describe('IdentificationFormWrapper — a save the server refuses', () => {
  it('says so once, as an error, and leaves the form open', async () => {
    postIdentificationForm.mockRejectedValue(new Error('refused'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const alert = jest.fn();
    const setSelectedForm = jest.fn();
    const screen = render(
      <AlertContext.Provider value={{ alert }}>
        <IdentificationFormWrapper
          surveyingOrganization="test-org"
          surveyingUser="Test User"
          setSelectedForm={setSelectedForm}
          setSurveyee={jest.fn()}
        />
      </AlertContext.Provider>
    );
    fireEvent.press(screen.getByTestId('formSubmit'));

    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls).toEqual([
      [expect.stringMatching(/has not been submitted/i), { tone: 'error' }],
    ]);
    expect(screen.queryByTestId('popup-error')).toBeNull();
    expect(setSelectedForm).not.toHaveBeenCalled();
    // eslint-disable-next-line no-console
    console.error.mockRestore();
  });
});

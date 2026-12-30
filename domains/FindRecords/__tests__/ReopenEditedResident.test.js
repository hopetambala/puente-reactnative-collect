/**
 * Reopening a resident's Identification record after saving it.
 *
 * Bug: Record History handed the edit form the resident it was opened with, so
 * after a save the form reopened with the old answers, and saving wrote them
 * back over the new ones.
 *
 * These run the real Find Records screens against a stand-in server.
 */
/* eslint-disable global-require */

import FindRecordsNavigator from '@app/domains/FindRecords/navigator';
import { AlertContextProvider } from '@context/alert.context';
import { UserContext } from '@context/auth.context';
import { OfflineContext } from '@context/offline.context';
import { NavigationContainer } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const RESIDENT_ID = 'resident-1';

// What the server holds, and whether the phone can reach it.
const mockServer = { resident: null, reachable: true, readsFail: false };

jest.mock('@app/services/parse/crud', () => ({
  updateObjectInClass: jest.fn((parseClass, objectId, fields) => {
    mockServer.resident = { ...mockServer.resident, ...fields };
    return Promise.resolve(mockServer.resident);
  }),
}));

jest.mock('@impacto-design-system/Extensions/FindResidents/_utils', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve([{ ...mockServer.resident }])),
  fetchResidentById: jest.fn(() =>
    Promise.resolve(
      mockServer.reachable && !mockServer.readsFail ? { ...mockServer.resident } : null
    )),
}));

jest.mock('@modules/offline', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve(mockServer.reachable)),
}));

jest.mock('@app/services/parse/client', () => {
  const query = {
    equalTo: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    descending: jest.fn().mockReturnThis(),
    find: jest.fn(() => Promise.resolve([])),
  };
  function MockParseObject() {}
  MockParseObject.extend = jest.fn(() => function MockModel() {});
  const parse = { Object: MockParseObject, Query: jest.fn(() => query) };
  return jest.fn(() => parse);
});

// The shared paper mock puts Button labels where getByText cannot find them.
jest.mock('react-native-paper', () => {
  const ReactLib = require('react');
  const { Text, TextInput, TouchableOpacity } = require('react-native');
  const pressable = ({ children, onPress, testID }) => ReactLib.createElement(
    TouchableOpacity,
    { onPress, testID },
    typeof children === 'string' ? ReactLib.createElement(Text, null, children) : children
  );
  const shared = jest.requireActual('react-native-paper');
  return {
    ...shared,
    Button: pressable,
    Card: pressable,
    Text: ({ children }) => ReactLib.createElement(Text, null, children),
    Searchbar: ({ value, onChangeText }) =>
      ReactLib.createElement(TextInput, { value, onChangeText }),
  };
});
jest.mock('@context/offline.context', () => {
  const ReactLib = require('react');
  return { OfflineContext: ReactLib.createContext(null) };
});
jest.mock('@modules/i18n', () => ({ t: (key) => key }));
jest.mock('@modules/cached-resources/populate-cache', () => ({
  storeAppVersion: jest.fn(() => Promise.resolve('test')),
}));
jest.mock('@modules/cached-resources', () => ({
  invalidateResidentCache: jest.fn(() => Promise.resolve()),
  postIdentificationForm: jest.fn(),
}));
jest.mock('@modules/async-storage', () => ({
  getData: jest.fn((key) => Promise.resolve(
    key === 'currentUser'
      ? { objectId: 'user-1', firstname: 'Made', lastname: 'Up', organization: 'Org' }
      : null
  )),
  storeData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@modules/offline/queue', () => ({
  isLocalId: () => false,
  readQueue: jest.fn(() => Promise.resolve({ records: null })),
}));
jest.mock('@app/domains/HomeScreen/components/CoachmarkOverlay', () => ({
  CoachmarkOverlay: () => null,
}));
jest.mock('@app/domains/DataCollection/formsConfig', () => ({ puenteForms: [] }));
jest.mock('@app/domains/FindRecords/FindRecordsFormsScreen', () => () => null);
jest.mock('@app/domains/DataCollection/Forms/SupplementaryForm', () => () => null);

// The shared mock's inputs cannot be typed in, and it has no FindResidents.
jest.mock('@impacto-design-system/Extensions', () => {
  const ReactLib = require('react');
  const { TextInput } = require('react-native');
  return {
    ErrorPicker: () => null,
    YupValidationPicker: () => undefined,
    FindResidents: jest.requireActual('@impacto-design-system/Extensions/FindResidents').default,
    PaperInputPicker: ({ data, formikProps }) => ReactLib.createElement(TextInput, {
      testID: `field-${data.formikKey}`,
      value: String(formikProps.values[data.formikKey] ?? ''),
      onChangeText: (text) => formikProps.setFieldValue(data.formikKey, text),
    }),
  };
});

// One screen at a time, as on the phone; the ones underneath stay mounted.
jest.mock('@react-navigation/native-stack', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const {
    createNavigatorFactory, StackRouter, useNavigationBuilder,
  } = require('@react-navigation/native');
  function MockStack(props) {
    const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
    return ReactLib.createElement(
      NavigationContent,
      null,
      state.routes.map((route, index) => ReactLib.createElement(
        View,
        {
          key: route.key,
          style: { display: index === state.index ? 'flex' : 'none' },
        },
        descriptors[route.key].render()
      ))
    );
  }
  return { createNativeStackNavigator: createNavigatorFactory(MockStack) };
});

const user = { objectId: 'user-1', organization: 'Org' };

const openFindRecords = () => render(
  <UserContext.Provider value={{ user }}>
    <OfflineContext.Provider value={{ residentOfflineData: () => Promise.resolve([]) }}>
      <AlertContextProvider>
        <NavigationContainer>
          <FindRecordsNavigator />
        </NavigationContainer>
      </AlertContextProvider>
    </OfflineContext.Provider>
  </UserContext.Provider>
);

const openHistory = async () => {
  fireEvent.press(await screen.findByText('findResident.residentPage.viewRecordHistory'));
};

const openIdentification = async () => {
  fireEvent.press(await screen.findByTestId(RESIDENT_ID));
  return screen.findByTestId('field-nickname');
};

const save = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId('formSubmit'));
  });
  await waitFor(() => expect(screen.queryByTestId('field-nickname')).toBeNull());
};

describe('reopening a resident after saving an edit', () => {
  beforeEach(async () => {
    mockServer.reachable = true;
    mockServer.readsFail = false;
    mockServer.resident = {
      objectId: RESIDENT_ID,
      fname: 'Prueba',
      lname: 'Uno',
      nickname: 'Old',
      telephoneNumber: '8090000000',
      createdAt: '2026-04-10T00:00:00.000Z',
    };
    openFindRecords();
    fireEvent.press(await screen.findByText(/Prueba/));
  });

  test('shows the saved answers, and a second save keeps them', async () => {
    await openHistory();
    await openIdentification();
    fireEvent.changeText(screen.getByTestId('field-nickname'), 'OldEdited');
    await save();
    expect(mockServer.resident.nickname).toBe('OldEdited');

    const nickname = await openIdentification();
    expect(nickname.props.value).toBe('OldEdited');

    await save();
    expect(mockServer.resident.nickname).toBe('OldEdited');
  });

  test('shows an answer somebody else saved since the list was loaded', async () => {
    await screen.findByText('findResident.residentPage.viewRecordHistory');
    mockServer.resident.telephoneNumber = '8091111111';
    await openHistory();

    await openIdentification();
    expect(screen.getByTestId('field-telephoneNumber').props.value).toBe('8091111111');
  });

  test.each([
    ['the connection drops', { reachable: false }],
    ['the resident cannot be read back', { readsFail: true }],
  ])('shows the saved answers when %s after the save', async (_, trouble) => {
    await openHistory();
    await openIdentification();
    fireEvent.changeText(screen.getByTestId('field-nickname'), 'OldEdited');
    Object.assign(mockServer, trouble);
    await save();

    expect((await openIdentification()).props.value).toBe('OldEdited');
  });

  test('keeps the saved answers on the resident page and list without a connection', async () => {
    await openHistory();
    await openIdentification();
    fireEvent.changeText(screen.getByTestId('field-nickname'), 'OldEdited');
    mockServer.reachable = false;
    await save();

    fireEvent.press(await screen.findByText('global.back'));
    expect(await screen.findByText('"OldEdited"')).toBeTruthy();

    await openHistory();
    expect((await openIdentification()).props.value).toBe('OldEdited');
  });

  test('shows a changed phone number when the record also has the older phone field', async () => {
    mockServer.resident.phone = '8090000000';
    await openHistory();
    await openIdentification();
    fireEvent.changeText(screen.getByTestId('field-telephoneNumber'), '8092222222');
    await save();

    await openIdentification();
    expect(screen.getByTestId('field-telephoneNumber').props.value).toBe('8092222222');
  });
});

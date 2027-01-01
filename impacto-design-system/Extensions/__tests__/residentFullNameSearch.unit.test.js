/**
 * What each resident search LISTS, for the same made-up people and the same
 * searches residentFullNameSearch.integration.test.js runs on a database.
 *
 * Two lists are filtered on the phone rather than by the server: everyone,
 * when there is no signal, and the residents still waiting to sync, when there
 * is. If either disagrees with the server, whether a person "already has a
 * record" depends on the signal.
 */
/* eslint-disable global-require */
import { RESIDENTS, SEARCHES } from '@app/test/fixtures/residentSearch';
import { OfflineContext } from '@context/offline.context';
import FindResidents from '@impacto-design-system/Extensions/FindResidents';
import ResidentIdSearchbar from '@impacto-design-system/Extensions/ResidentIdSearchbar';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

const mockParseSearch = jest.fn();
jest.mock('@impacto-design-system/Extensions/FindResidents/_utils', () => ({
  __esModule: true,
  default: (...args) => mockParseSearch(...args),
}));
jest.mock('@impacto-design-system/Extensions/ResidentIdSearchbar/utils', () => ({
  __esModule: true,
  default: (...args) => mockParseSearch(...args),
}));

const mockCheckOnlineStatus = jest.fn();
jest.mock('@modules/offline', () => (...args) => mockCheckOnlineStatus(...args));

const mockReadQueue = jest.fn();
jest.mock('@modules/offline/queue', () => ({
  readQueue: (...args) => mockReadQueue(...args),
}));

jest.mock('@modules/async-storage', () => ({
  getData: jest.fn().mockResolvedValue(null),
  storeData: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@context/offline.context', () => ({
  OfflineContext: require('react').createContext({}),
}));

jest.mock('@modules/i18n', () => ({ t: (key) => key }));

jest.mock('react-native-paper', () => {
  const mockReact = require('react');
  const { Text, TextInput, TouchableOpacity } = require('react-native');
  return {
    useTheme: () => ({ colors: {} }),
    Searchbar: ({ value, onChangeText }) =>
      mockReact.createElement(TextInput, { testID: 'searchbar', value, onChangeText }),
    Button: ({ onPress }) => mockReact.createElement(TouchableOpacity, { onPress }),
    Text: ({ children }) => mockReact.createElement(Text, null, children),
  };
});

jest.mock('@impacto-design-system/Extensions/FindResidents/index.styles', () => () => ({}));
jest.mock('@impacto-design-system/Extensions/FindResidents/Resident/ResidentPage', () => () => null);
jest.mock('@impacto-design-system/Extensions/FindResidents/Resident/ResidentCard', () => {
  const mockReact = require('react');
  const { Text } = require('react-native');
  return ({ resident }) =>
    mockReact.createElement(Text, null, `${resident.fname} ${resident.lname}`);
});

const SCREENS = [
  ['Find Records', <FindResidents organization="testORG" setSelectPerson={jest.fn()} />],
  [
    'the search during collection',
    <ResidentIdSearchbar
      surveyee={{}}
      setSurveyee={jest.fn()}
      surveyingOrganization="testORG"
    />,
  ],
];

const fullName = ({ fname, lname }) => `${fname} ${lname}`;

/** Everyone from the fixture who is on screen, by key. */
const listed = () =>
  RESIDENTS.filter(
    (resident) =>
      screen.queryAllByText(fullName(resident), { normalizer: (text) => text }).length > 0
  ).map(({ objectId }) => objectId);

const search = async (screenUnderTest, typed) => {
  render(
    <OfflineContext.Provider value={{ residentOfflineData: async () => RESIDENTS }}>
      {screenUnderTest}
    </OfflineContext.Provider>
  );
  await act(async () => {});
  fireEvent.changeText(screen.getByTestId('searchbar'), typed);
  // Past the longer of the two debounces, then let the search it starts land.
  await act(async () => { jest.advanceTimersByTime(1000); });
  await act(async () => {});
};

beforeEach(() => {
  jest.useFakeTimers();
  mockParseSearch.mockResolvedValue([]);
  mockReadQueue.mockResolvedValue({ records: null });
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
});

describe.each(SCREENS)('%s, offline', (_name, screenUnderTest) => {
  beforeEach(() => mockCheckOnlineStatus.mockResolvedValue(false));

  it.each(SEARCHES)('%j lists %j', async (typed, expected) => {
    await search(screenUnderTest, typed);

    expect(listed()).toEqual(expected);
  });

  // The phone has always matched the middle of a name too. The server does not,
  // and taking it away would hide people a surveyor can find today.
  it.each([
    ['arci', ['mariaJose']],
    ['aria Jose Lop', ['mariaJose']],
  ])('still matches the middle of a name: %j', async (typed, expected) => {
    await search(screenUnderTest, typed);

    expect(listed()).toEqual(expected);
  });
});

describe.each(SCREENS)('%s, online with residents waiting to sync', (_name, screenUnderTest) => {
  beforeEach(() => {
    mockCheckOnlineStatus.mockResolvedValue(true);
    mockReadQueue.mockResolvedValue({
      records: RESIDENTS.map((localObject) => ({ localObject })),
    });
  });

  it.each(SEARCHES)('%j lists %j', async (typed, expected) => {
    await search(screenUnderTest, typed);

    expect(listed()).toEqual(expected);
  });
});

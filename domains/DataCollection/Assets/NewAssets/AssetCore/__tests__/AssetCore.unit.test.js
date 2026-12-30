import AssetCore from '@app/domains/DataCollection/Assets/NewAssets/AssetCore';
import { AlertContext } from '@context/alert.context';
import { postAssetForm } from '@modules/cached-resources';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

jest.mock('@modules/cached-resources', () => ({ postAssetForm: jest.fn() }));
jest.mock('@modules/async-storage', () => ({
  getData: jest.fn(() => Promise.resolve({ objectId: 'user-1' })),
}));
jest.mock('@modules/i18n', () => ({ t: (key) => key }));

// Visible when it has something to say, so a second message cannot hide.
jest.mock('@impacto-design-system/Base', () => {
  // eslint-disable-next-line global-require
  const { createElement: h } = require('react');
  // eslint-disable-next-line global-require
  const { Text, View } = require('react-native');
  return {
    Button: ({ onPress, buttonText }) => h(Text, { onPress }, buttonText),
    PopupError: ({ error }) => (error ? h(View, { testID: 'popup-error' }) : null),
  };
});

it('says a refused save was not submitted once, as an error', async () => {
  postAssetForm.mockRejectedValue(new Error('refused'));
  jest.spyOn(console, 'log').mockImplementation(() => {});
  const alert = jest.fn();
  const screen = render(
    <AlertContext.Provider value={{ alert }}>
      <AssetCore
        setSelectedAsset={jest.fn()}
        surveyingUser="Test User"
        surveyingOrganization="Test Org"
        setPage={jest.fn()}
      />
    </AlertContext.Provider>
  );
  fireEvent.press(screen.getByText('global.emptyForm'));

  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(alert.mock.calls).toEqual([['submissionError.error', { tone: 'error' }]]);
  expect(screen.queryByTestId('popup-error')).toBeNull();
  // eslint-disable-next-line no-console
  console.log.mockRestore();
});

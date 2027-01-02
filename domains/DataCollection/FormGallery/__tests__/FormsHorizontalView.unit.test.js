import FormsHorizontalView from '@app/domains/DataCollection/FormGallery/FormsHorizontalView';
import { render } from '@testing-library/react-native';
import React from 'react';
import { ScrollView } from 'react-native';

jest.mock('@modules/i18n', () => ({ t: (key) => key }));
// The shared mock's Text cannot be found by what it says.
jest.mock('react-native-paper', () => ({
  ...jest.requireActual('@app/__mocks__/react-native-paper'),
  // eslint-disable-next-line global-require
  Text: require('react-native').Text,
}));
jest.mock('@impacto-design-system/Cards/ModernCard', () => ({ children }) => children);

const sideways = (screen) =>
  screen.UNSAFE_queryAllByType(ScrollView).filter(({ props }) => props.horizontal);

// A sideways scroller gives what is inside it unlimited width, so a sentence
// never wraps and its end is off the screen.
describe('FormsHorizontalView', () => {
  it('keeps the "no custom forms" message out of the sideways scroller', () => {
    const screen = render(<FormsHorizontalView forms={[]} navigateToCustomForm={jest.fn()} />);

    expect(screen.getByText(/formsGallery.noCustomForms/)).toBeTruthy();
    expect(sideways(screen)).toHaveLength(0);
  });

  it('still scrolls sideways through the forms there are', () => {
    const screen = render(
      <FormsHorizontalView forms={[{ objectId: 'a', name: 'One' }]} navigateToCustomForm={jest.fn()} />
    );

    expect(screen.queryByText(/formsGallery.noCustomForms/)).toBeNull();
    expect(sideways(screen)).toHaveLength(1);
  });
});

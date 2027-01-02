/**
 * Forms - Unit Tests
 *
 * RED phase: the suggested-forms empty state must not be nested inside the
 * horizontal ScrollView. A horizontal ScrollView lays its children out in
 * unbounded horizontal space, so a Text inside it never wraps — the message
 * runs off the right edge of the screen instead of wrapping onto a second line.
 */

import Forms from '@app/domains/DataCollection/Forms';
import en from '@modules/i18n/english/en.json';
import hk from '@modules/i18n/kreyol/hk.json';
import es from '@modules/i18n/spanish/es.json';
import { act, render } from '@testing-library/react-native';
import React from 'react';
import { ScrollView } from 'react-native';

jest.mock('@modules/i18n', () => ({ t: (key) => key }));

jest.mock('@modules/theme', () => ({
  createLayoutStyles: () => ({
    screenContainer: {},
    container: {},
    screenRow: {},
    cardSmallStyle: {},
  }),
  typography: {
    heading3: { fontSize: 24 },
    body2: { fontSize: 14 },
  },
}));

jest.mock('@modules/utils/animations', () => ({
  MOTION_TOKENS: { duration: { base: 200, slow: 400 } },
}));

jest.mock('@app/domains/DataCollection/Forms/index.styles', () => () => ({
  cardContainer: {},
  textContainer: {},
  text: {},
}));

jest.mock('@app/assets/graphics/static/Submission-Page-Icon.svg', () => () => null);
jest.mock('@app/domains/DataCollection/GdprCompliance', () => ({ setConsent }) => {
  // eslint-disable-next-line global-require
  require('react').useEffect(() => setConsent(true), [setConsent]);
  return null;
});
const mockSaved = jest.fn();
jest.mock('@app/domains/DataCollection/Forms/IdentificationForm', () => ({ onSaved }) => {
  mockSaved.mockImplementation(onSaved);
  return null;
});
jest.mock('@app/domains/DataCollection/Forms/SupplementaryForm', () => () => null);
jest.mock('@impacto-design-system/Extensions/ResidentIdSearchbar', () => () => null);

jest.mock('@impacto-design-system/Cards/ModernCard', () => {
  // eslint-disable-next-line global-require
  const ReactLocal = require('react');
  return ({ children }) => ReactLocal.createElement('view', null, children);
});

const baseProps = {
  navigation: { navigate: jest.fn(), goBack: jest.fn() },
  navigateToGallery: jest.fn(),
  navigateToCustomForm: jest.fn(),
  selectedForm: '',
  setSelectedForm: jest.fn(),
  navigateToNewRecord: jest.fn(),
  scrollViewScroll: false,
  setScrollViewScroll: jest.fn(),
  pinnedForms: [],
  surveyingUser: 'u1',
  surveyingOrganization: 'org',
  surveyee: {},
  setSurveyee: jest.fn(),
  customForm: null,
  navigateToRoot: jest.fn(),
};

const horizontalScrollViews = (renderResult) =>
  renderResult.UNSAFE_queryAllByType(ScrollView).filter((sv) => sv.props.horizontal === true);

describe('Forms', () => {
  // The headline stays on screen long after the notice has gone. "Submitted",
  // about a record that is only on this phone, invites closing the app on it.
  describe('after saving', () => {
    const headlineAfterSaving = (result) => {
      const { rerender, toJSON } = render(<Forms {...baseProps} selectedForm="id" />);
      act(() => mockSaved(result));
      rerender(<Forms {...baseProps} selectedForm="" />);
      return JSON.stringify(toJSON());
    };

    it('does not say submitted about a record that is still on the phone', () => {
      const screen = headlineAfterSaving({ isOfflineLocal: true });
      expect(screen).toContain('forms.savedOffline');
      expect(screen).not.toContain('forms.successfullySubmitted');
    });

    it('says submitted about a record the server has', () => {
      const screen = headlineAfterSaving({ objectId: 'abc' });
      expect(screen).toContain('forms.successfullySubmitted');
      expect(screen).not.toContain('forms.savedOffline');
    });

    it('says nothing more than that the form was sent', () => {
      const screen = headlineAfterSaving({ objectId: 'abc' });
      expect(screen).not.toContain('forms.grabCoffee');
    });

    it.each([
      ['English', en, 'Form sent.'],
      ['Spanish', es, 'Formulario enviado.'],
      ['Kreyòl', hk, 'Fòm nan voye.'],
    ])('%s says the form was sent', (_language, catalog, message) => {
      expect(catalog.forms.successfullySubmitted).toBe(message);
      expect(catalog.forms.grabCoffee).toBeUndefined();
    });
  });

  describe('suggested-forms empty state', () => {
    it('renders no horizontal ScrollView when there are no pinned forms, so the message can wrap', () => {
      const renderResult = render(<Forms {...baseProps} pinnedForms={[]} />);

      expect(horizontalScrollViews(renderResult)).toHaveLength(0);
    });

    it('still renders the horizontal ScrollView when pinned forms exist', () => {
      const renderResult = render(
        <Forms {...baseProps} pinnedForms={[{ tag: 'id', name: 'Resident ID' }]} />
      );

      expect(horizontalScrollViews(renderResult)).toHaveLength(1);
    });
  });
});

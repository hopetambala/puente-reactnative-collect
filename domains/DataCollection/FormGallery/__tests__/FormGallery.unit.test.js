/**
 * FormGallery - Unit Tests
 *
 * RED phase: the pinned-forms empty state must not be nested inside the
 * horizontal ScrollView. A horizontal ScrollView lays its children out in
 * unbounded horizontal space, so a Text inside it never wraps — the message
 * runs off the right edge of the screen instead of wrapping onto a second line.
 */

import FormGallery from '@app/domains/DataCollection/FormGallery';
import { AlertContext } from '@context/alert.context';
import { getData } from '@modules/async-storage';
import { customFormsQuery } from '@modules/cached-resources';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { ScrollView } from 'react-native';

jest.mock('@modules/i18n', () => ({ t: (key) => key }));

jest.mock('@modules/theme', () => ({
  createLayoutStyles: () => ({ screenRow: {}, cardSmallStyle: {} }),
}));

jest.mock('@modules/async-storage', () => ({
  getData: jest.fn().mockResolvedValue([]),
  storeData: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@modules/cached-resources', () => ({
  customFormsQuery: jest.fn().mockResolvedValue([]),
}));

jest.mock('@modules/utils/animations', () => ({
  MOTION_TOKENS: { duration: { base: 200 } },
}));

jest.mock('@app/domains/DataCollection/FormGallery/index.styles', () => () => ({
  header: {},
  cardContainer: {},
  textContainer: {},
  text: {},
}));

jest.mock('@app/domains/DataCollection/FormGallery/FormsHorizontalView', () => ({ forms, header }) => {
  // eslint-disable-next-line global-require
  const { createElement: h } = require('react');
  // eslint-disable-next-line global-require
  const { Text } = require('react-native');
  // Only the "Custom Forms" row has no header.
  return header ? null : forms.map(({ name }) => h(Text, { key: name }, name));
});

jest.mock('@impacto-design-system/Cards/SmallCardsCarousel', () => () => null);

jest.mock('@impacto-design-system/Cards/ModernCard', () => {
  // eslint-disable-next-line global-require
  const ReactLocal = require('react');
  return ({ children }) => ReactLocal.createElement('view', null, children);
});

const baseProps = {
  navigateToNewRecord: jest.fn(),
  navigateToCustomForm: jest.fn(),
  puenteForms: [],
  pinnedForms: [],
  setPinnedForms: jest.fn(),
  setLoading: jest.fn(),
  surveyingOrganization: 'org',
};

const showMessage = jest.fn();
const alertContextValue = { alert: showMessage };

const renderGallery = (props) =>
  render(
    <AlertContext.Provider value={alertContextValue}>
      <FormGallery {...baseProps} {...props} />
    </AlertContext.Provider>
  );

const horizontalScrollViews = (renderResult) =>
  renderResult.UNSAFE_queryAllByType(ScrollView).filter((sv) => sv.props.horizontal === true);

describe('FormGallery', () => {
  describe('pinned-forms empty state', () => {
    it('renders no horizontal ScrollView when there are no pinned forms, so the message can wrap', () => {
      const renderResult = renderGallery({ pinnedForms: [] });

      expect(horizontalScrollViews(renderResult)).toHaveLength(0);
    });

    it('still renders the horizontal ScrollView when pinned forms exist', () => {
      const renderResult = renderGallery({ pinnedForms: [{ tag: 'id', name: 'Resident ID' }] });

      expect(horizontalScrollViews(renderResult)).toHaveLength(1);
    });
  });

  describe('refreshing the custom forms', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      getData.mockResolvedValue([{ objectId: 'form-1', name: 'Saved form' }]);
    });

    const refresh = async () => {
      const gallery = renderGallery();
      await gallery.findByText('Saved form');
      fireEvent.press(gallery.getAllByLabelText('global.refresh')[0]);
      return gallery;
    };

    it('says a failed refresh failed once, stops the spinner and keeps the forms', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      customFormsQuery.mockRejectedValueOnce(new Error('refused'));

      const { getByText } = await refresh();

      await waitFor(() => expect(baseProps.setLoading.mock.calls).toEqual([[true], [false]]));
      expect(showMessage.mock.calls).toEqual([['formCounts.error', { tone: 'error' }]]);
      expect(getByText('Saved form')).toBeTruthy();
      // eslint-disable-next-line no-console
      console.error.mockRestore();
    });

    it('shows the new forms and no error when it works', async () => {
      customFormsQuery.mockResolvedValueOnce([{ objectId: 'form-2', name: 'New form' }]);

      const { findByText } = await refresh();

      expect(await findByText('New form')).toBeTruthy();
      expect(baseProps.setLoading.mock.calls).toEqual([[true], [false]]);
      expect(showMessage).not.toHaveBeenCalled();
    });
  });
});

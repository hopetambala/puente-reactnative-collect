import { ThemeContext } from '@app/context/theme.context';
import Onboarding from '@app/domains/Onboarding';
import I18n from '@modules/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@app/assets/graphics/static/Logo-Black.svg', () => 'PuenteLogo');
jest.mock('expo-location', () => ({}));
jest.mock('@app/domains/Onboarding/components/ConfettiBurst', () => ({ ConfettiBurst: () => null }));
jest.mock('@app/domains/Onboarding/components/DriftingShapes', () => ({ DriftingShapes: () => null }));
// The shared mock in jest.setup.js has no Animated.ScrollView and none of the
// slide or fade-down animations onboarding uses.
jest.mock('react-native-reanimated', () => {
  const Plain = ({ children }) => children || null;
  const animation = {};
  ['damping', 'delay', 'duration', 'springify', 'stiffness'].forEach((step) => {
    animation[step] = () => animation;
  });
  return {
    __esModule: true,
    default: {
      View: Plain, Text: Plain, ScrollView: Plain, createAnimatedComponent: (Component) => Component,
    },
    Easing: { bezier: () => undefined },
    FadeIn: animation,
    FadeInDown: animation,
    FadeInUp: animation,
    SlideInLeft: animation,
    SlideInRight: animation,
    interpolate: () => 0,
    useAnimatedStyle: () => ({}),
    useSharedValue: (value) => ({ value }),
    withSpring: (value) => value,
  };
});

describe('the language step of onboarding', () => {
  const original = I18n.locale;
  afterEach(async () => {
    I18n.locale = original;
    await AsyncStorage.clear();
  });

  it('keeps the chosen language for the next time the app is opened', async () => {
    await AsyncStorage.setItem('onboardingStep', JSON.stringify(5));
    const { findByLabelText } = render(
      <ThemeContext.Provider value={{ mode: 'light', toggleTheme: jest.fn() }}>
        <Onboarding navigation={{ replace: jest.fn(), navigate: jest.fn() }} />
      </ThemeContext.Provider>
    );

    const kreyol = await findByLabelText('Kreyòl');
    await act(async () => { fireEvent.press(kreyol); });

    expect(I18n.locale).toBe('hk');
    expect(await AsyncStorage.getItem('locale')).toBe(JSON.stringify('hk'));
  });
});

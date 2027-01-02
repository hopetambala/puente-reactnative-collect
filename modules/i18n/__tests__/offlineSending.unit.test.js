/**
 * Forms saved offline are only sent when someone taps the button in the Offline
 * tab. A surveyor told they sync by themselves may never send them.
 */
import en from '@modules/i18n/english/en.json';
import hk from '@modules/i18n/kreyol/hk.json';
import es from '@modules/i18n/spanish/es.json';

describe.each([
  ['English', en],
  ['Spanish', es],
  ['Kreyòl', hk],
])('%s offline messages', (_language, { forms, bottomTab }) => {
  it.each(['offlineBanner', 'savedOffline'])('%s does not promise automatic sending', (key) => {
    expect(forms[key]).not.toMatch(/autom[aá]ti|otomatik/i);
  });

  it.each(['offlineBanner', 'savedOffline'])('%s names the tab that sends them', (key) => {
    expect(forms[key]).toContain(bottomTab.offline);
  });
});

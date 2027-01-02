/**
 * Nobody at Puente reads Kreyòl fluently, so a wrong phrase can ship and stay.
 * Several said the opposite of the English, and some were labels on health
 * measurements and survey questions, where a wrong word means a wrong record.
 *
 * These checks cannot judge a translation. They catch what has gone wrong
 * before: a lost "not", the wrong unit, and English or French left in place.
 */
import en from "@modules/i18n/english/en.json";
import hk from "@modules/i18n/kreyol/hk.json";

const strings = (node, path = []) =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[[...path, key].join("."), value]]
      : strings(value, [...path, key])
  );

const english = Object.fromEntries(strings(en));
const at = (path) => path.split(".").reduce((node, key) => node[key], hk);

describe("Kreyòl catalog", () => {
  it.each([
    "signIn.unableLogin",
    "signIn.usernamePasswordIncorrect",
    "pinCode.getPinCode.incorrect1",
    "pinCode.getPinCode.incorrect2",
    "passwordSettings.wrongCreds",
  ])("keeps the 'not' in %s", (path) => {
    expect(at(path)).toMatch(/(^|\s)pa\s/);
  });

  it("measures height in inches, not feet", () => {
    expect(hk.vitals.inches).toBe("Pous");
  });

  it("counts heartbeats for the pulse and breaths for breathing", () => {
    expect(hk.vitals.bpm).toMatch(/batman/i);
    expect(hk.vitals.breathspm).toMatch(/souf/i);
  });

  it("asks what kind of water people drink, not how much they use", () => {
    expect(hk.environmentalHealth.typeOfWater.label).toMatch(/kalite/i);
    expect(hk.environmentalHealth.typeOfWater.label).toMatch(/bwè/i);
  });

  it("asks about children of every age group, not only under five", () => {
    expect(hk.environmentalHealth.numberChildrenUnder5.label).not.toMatch(/5/);
  });

  it("says 'next' the same way everywhere, and never 'before'", () => {
    expect(hk.coachmarks.next).toBe(hk.onboarding.next);
    expect(hk.coachmarks.next).not.toMatch(/anvan/i);
  });

  it("has no English or French left in the middle of a phrase", () => {
    const leftover =
      /\b(add|previous|passward|custom|offline|envoy[ae]r|organization\w+|tableau|prépa|suiv)(?![\wà-ÿ])|dònnees|priorité/i;

    expect(strings(hk).filter(([, text]) => leftover.test(text))).toEqual([]);
  });

  it("breaks lines where the English does", () => {
    const breaks = (text) => text.split("\n").length;

    expect(
      strings(hk).filter(([path, text]) => breaks(text) !== breaks(english[path]))
    ).toEqual([]);
  });
});

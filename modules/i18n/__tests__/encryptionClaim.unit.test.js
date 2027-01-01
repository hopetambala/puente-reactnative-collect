import en from "@modules/i18n/english/en.json";
import hk from "@modules/i18n/kreyol/hk.json";
import es from "@modules/i18n/spanish/es.json";

// Puente does not encrypt records end to end: authorized people can read them
// on the server. The app must not say that it does, in any language.
const END_TO_END = /end[- ]to[- ]end|extremo a extremo|fen a fen|bout an bout/i;

describe("encryption claim", () => {
  it.each([
    ["English", en],
    ["Spanish", es],
    ["Kreyòl", hk],
  ])("%s does not promise end-to-end encryption", (_language, strings) => {
    expect(JSON.stringify(strings)).not.toMatch(END_TO_END);
  });
});

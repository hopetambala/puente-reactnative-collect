/**
 * Puente's Spanish says "usted", never "tú". The catalog had drifted into both,
 * sometimes inside one sentence.
 *
 * Commands are the easy ones to miss, because they carry no pronoun: "toca" is
 * tú and "toque" is usted. Many also have an innocent reading ("una captura",
 * "cuando busca"), so those only count where a command can stand: at the start
 * of a sentence or a clause.
 *
 * A word this does not know will get past it. Add it when you find one.
 */
import es from "@modules/i18n/spanish/es.json";

const words = (list) => list.trim().split(/\s+/).join("|");
// \b does not know that "ú" is a letter, so the edges are spelled out.
const LETTER = "a-záéíóúüñ";
const anywhere = (list) => `(?<![${LETTER}])(?:${words(list)})(?![${LETTER}])`;

const PRONOUNS = anywhere(`
  tú tu tus te ti contigo tuyo tuya tuyos tuyas
`);

const VERBS = anywhere(`
  estás has hayas eres tienes puedes quieres debes necesitas vas ves recuerdas
  olvidaste pierdas reconectas reconectes elimines borres cierres uses olvides
  cambies intentes conectes vuelvas seas estés hagas tengas puedas
`);

// A command with "te" or "lo" attached: "regístrate", "inténtalo", "hazlo".
// Verbs in -er and -ir take that same "-alo" ending for usted ("hágalo"), so
// those are named and skipped.
const USTED_WITH_LO = `(?:${words(`
  hága pónga díga tráiga manténga ábra escríba elíja envuélva véa léa compárta
`)})l[oa]s?`;
const COMMANDS_WITH_ENDING = `(?<![${LETTER}])(?!${USTED_WITH_LO}(?![${LETTER}]))[${LETTER}]*[áéíóú][${LETTER}]*a(?:te|l[oa]s?)(?![${LETTER}])|${anywhere("hazlo hazla ponlo dile dinos")}`;

const COMMANDS = `(?:^|[.:;,!?¡¿—–-]\\s*|\\s(?:y|e|o|ni)\\s)(?:${words(`
  abre activa actualiza administra agrega busca califica cambia captura cierra
  comienza completa comprueba consulta contacta convierte crea descarga elige
  elimina empieza entra envía escoge escribe espera etiqueta guarda haz ingresa
  inicia intenta mantén mira personaliza presiona prueba pulsa recopila regresa
  revisa selecciona sincroniza toca toma trabaja usa utiliza ve verifica vuelve
`)})(?![${LETTER}])`;

const INFORMAL = new RegExp(
  [PRONOUNS, VERBS, COMMANDS_WITH_ENDING, COMMANDS].join("|"),
  "i"
);

const strings = (node, path = []) =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[[...path, key].join("."), value]]
      : strings(value, [...path, key])
  );

describe("Spanish catalog", () => {
  it("speaks to people as usted, never tú", () => {
    const informal = strings(es).filter(([, text]) => INFORMAL.test(text));

    expect(informal).toEqual([]);
  });

  it.each([
    "Toca Reintentar.",
    "Guardado. Para enviarlo, abre la pestaña.",
    "Inténtalo de nuevo",
    "Revise la conexión e intenta de nuevo",
    "¡Estás al día!",
    "Regístrate",
    "Hazlo tuyo",
    "¿Olvidó tu contraseña?",
  ])("recognizes tú in %j", (text) => {
    expect(text).toMatch(INFORMAL);
  });

  it.each([
    "Toque Reintentar.",
    "Inténtelo de nuevo",
    "Hágalo Suyo",
    "Está al día",
    "Tipo de agua que toma",
    "Se descargan cuando busca.",
    "Una captura de pantalla",
    "Las fotos y los registros se guardarán",
  ])("accepts usted and plain description in %j", (text) => {
    expect(text).not.toMatch(INFORMAL);
  });
});

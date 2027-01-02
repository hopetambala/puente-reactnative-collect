/**
 * Spanish that said something other than the English.
 *
 * Several of these are answers on a health form. The record keeps the option's
 * value, not its wording, so a wrong word here means a wrong answer saved:
 * "Últimos 5 años" was filed as MORE than five years.
 */

import medicalForm from '@app/domains/DataCollection/Forms/SupplementaryForm/configs/medical-evaluation.config';
import es from '@modules/i18n/spanish/es.json';

const phrase = (key) => key.split('.').reduce((value, part) => value[part], es);
const phrases = (value, path = '') =>
  typeof value === 'string'
    ? [[path, value]]
    : Object.entries(value).flatMap(([key, child]) => phrases(child, path ? `${path}.${key}` : key));

describe('answers on the health forms', () => {
  it.each([
    ['within_last_year', 'En el último año'],
    ['within_last_5_years', 'En los últimos 5 años'],
    ['after_5_years', 'Hace más de 5 años'],
  ])('a duration saved as %s reads "%s"', (saved, wording) => {
    const option = medicalForm.fields
      .flatMap(({ options }) => options ?? [])
      .find(({ value }) => value === saved);

    expect(phrase(option.label)).toBe(wording);
  });

  it.each([
    ['environmentalHealth.houseMaterials.block', 'Block'], // was a city block
    ['identificationForm.educationLevel.someHS', 'No terminó la escuela secundaria'], // was "some institute"
    ['identificationForm.educationLevel.lessPrim', 'No terminó la primaria'], // "termino" is "I finish"
    ['identificationForm.educationLevel.prim', 'Terminó la primaria'],
    ['identificationForm.educationLevel.hs', 'Terminó la escuela secundaria'],
  ])('%s reads "%s"', (key, wording) => {
    expect(phrase(key)).toBe(wording);
  });
});

describe('questions and headings', () => {
  it.each([
    // The choices include 6-12 and 13-18, which the question left out.
    ['environmentalHealth.numberChildrenUnder5.label', /grupos de edad/],
    ['environmentalHealth.trashBetweenPickups', /entre una recogida y otra/],
    ['evaluationMedical.problemSuddenness.label', /^Inicio del problema$/],
    // Short, because the field cuts a longer label off before "en ayunas".
    ['vitals.bloodSugar', /^Glucosa en ayunas$/],
    ['vitals.breathspm', /^Respiraciones por minuto$/],
  ])('%s asks what the English asks', (key, wording) => {
    expect(phrase(key)).toMatch(wording);
  });

  it('never calls vital signs "vital parts"', () => {
    ['vitals.name', 'cards.smallCards.vitals', 'puenteForms.Vitals', 'formCounts.vitalsForms'].forEach((key) => {
      expect(phrase(key)).toMatch(/signos vitales/i);
    });
    expect(JSON.stringify(es)).not.toMatch(/partes vitales|formas vitales/i);
  });
});

describe('buttons and messages', () => {
  it.each([
    ['global.submit', 'Enviar'], // "entrega" is a delivery
    ['forms.returnHome', 'Volver al inicio'], // "volver a casa" is going home
    ['signUp.firstName', 'Nombre'],
    ['signIn.deleteCreds', 'Borrar usuario y contraseña'], // it deletes no user
    ['signIn.unableLogin', 'No se pudo iniciar sesión'],
    ['signIn.forgotPassword.backToSignIn', 'Volver al inicio de sesión'],
    ['feedback.feedback', 'Comentarios'],
  ])('%s reads "%s"', (key, wording) => {
    expect(phrase(key)).toBe(wording);
  });

  it('offers to use the saved credentials, not to save them', () => {
    expect(phrase('signIn.credentialsModal.useCreds')).toMatch(/usar/);
  });

  // "Forma" is a shape. "De forma permanente" is the one right use.
  it('calls a form a "formulario"', () => {
    const wrong = phrases(es).filter(([, text]) => /\bforma(s|r)?\b/i.test(text.replace(/de forma /gi, '')));
    expect(wrong).toEqual([]);
  });
});

it('writes accents', () => {
  const missing = /\b(electronico|esta seguro|indice|presion|dias|clinica|saturacion|azucar|ingles|cedula|termino|sanemiento|sanguinia)\b/i;
  expect(phrases(es).filter(([, text]) => missing.test(text))).toEqual([]);
  expect(phrase('global.yes')).toBe('Sí');
});

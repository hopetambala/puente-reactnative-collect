/**
 * Made-up residents, and what each search must find among them.
 *
 * One table, used against the real query (residentFullNameSearch.integration)
 * and against both offline lists, so "online and offline agree" is something
 * the suite checks rather than something a comment claims.
 */
const ORGANIZATION = "Search Test Org";
const ORGANIZATION_ALIAS = "Search Test Org Clinic";
const OTHER_ORGANIZATION = "Somebody Else Org";

/** The five fields dedupeResidents compares; equal ones mean "same person". */
const demographics = {
  sex: "Female",
  marriageStatus: "Single",
  educationLevel: "Highschool",
};

const RESIDENTS = [
  { key: "mariaJose", fname: "Maria Jose", lname: "Lopez Garcia" },
  // Share one name each with the person above, and must not come back with her.
  { key: "mariaPerez", fname: "Maria", lname: "Perez" },
  { key: "anaLopez", fname: "Ana", lname: "Lopez", surveyingOrganization: ORGANIZATION_ALIAS },
  // Stored with accents, and with a space left behind by the phone's keyboard.
  { key: "ines", fname: "Inés ", lname: "Peña" },
  { key: "jeanBaptiste", fname: "Jean-Baptiste", lname: "Pierre" },
  { key: "rosa", fname: "Rosa (Tata)", lname: "Mejia" },
  {
    key: "ids",
    fname: "Carmen",
    lname: "Duarte",
    nickname: "La Flaca",
    cedulaNumber: "402-1234567-8",
    householdId: "Casa 12",
  },
].map(({ key, ...resident }) => ({
  objectId: key,
  surveyingOrganization: ORGANIZATION,
  ...demographics,
  ...resident,
}));

/** [what is typed, who must be found] — nobody else may be. */
const SEARCHES = [
  ["Maria Lopez", ["mariaJose"]],
  ["maria lopez", ["mariaJose"]],
  ["Lopez Maria", ["mariaJose"]],
  ["Maria Jose Lopez Garcia", ["mariaJose"]],
  ["Lopez Garcia Maria Jose", ["mariaJose"]],
  ["Jose Lopez", ["mariaJose"]],
  ["Maria Garcia", ["mariaJose"]],
  // Still typing the last name.
  ["Maria Lo", ["mariaJose"]],
  ["  Maria   Lopez  ", ["mariaJose"]],
  // Android's keyboard adds the space after a suggested word.
  ["Maria ", ["mariaJose", "mariaPerez"]],
  // Two real names that belong to two different people.
  ["Ana Perez", []],
  ["Ines Pena", ["ines"]],
  ["Inés Peña", ["ines"]],
  ["INES PEÑA", ["ines"]],
  ["ines", ["ines"]],
  ["María López", ["mariaJose"]],
  ["Jean Pierre", ["jeanBaptiste"]],
  ["Jean Baptiste Pierre", ["jeanBaptiste"]],
  ["Rosa (Tata) Mejia", ["rosa"]],
  ["Rosa .Tata. Mejia", []],
  ["Mar(ia Lop*", []],
  // What one-word and ID searches already did.
  ["Lopez", ["mariaJose", "anaLopez"]],
  ["La Flaca", ["ids"]],
  ["402-1234", ["ids"]],
  ["Casa 12", ["ids"]],
];

module.exports = {
  ORGANIZATION,
  ORGANIZATION_ALIAS,
  OTHER_ORGANIZATION,
  RESIDENTS,
  SEARCHES,
};

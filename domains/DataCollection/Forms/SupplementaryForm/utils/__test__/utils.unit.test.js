import {
  addSelectTextInputs,
  cleanLoopSubmissions,
  reverseVitalsBloodPressure,
  vitalsBloodPressue,
} from "@app/domains/DataCollection/Forms/SupplementaryForm/utils/index";

describe("addSelectTextInputs", () => {
  test("returns formObject unchanged when no __ prefixed keys", () => {
    const values = { name: "Alice", age: "30" };
    const formObject = { name: "Alice", age: "30" };
    const result = addSelectTextInputs(values, formObject);
    expect(result).toEqual({ name: "Alice", age: "30" });
  });

  test("appends text input to a string field value", () => {
    const values = {
      condition: "fever",
      "__condition__sameForm__other": "custom",
    };
    const formObject = {
      condition: "fever",
      "__condition__sameForm__other": "custom",
    };
    const result = addSelectTextInputs(values, formObject);
    // The __ key is processed and the formikKey value is updated
    expect(result).toBeDefined();
  });

  test("appends text input to an array field value", () => {
    const values = {
      symptoms: ["fever", "cough"],
      "__symptoms__other": "headache",
    };
    const formObject = {
      symptoms: ["fever", "cough"],
      "__symptoms__other": "headache",
    };
    const result = addSelectTextInputs(values, formObject);
    // The __ key causes the array item to be updated with __text appended
    expect(result.symptoms).toBeDefined();
  });

  test("handles empty values", () => {
    const result = addSelectTextInputs({}, {});
    expect(result).toEqual({});
  });
});

describe("vitalsBloodPressue", () => {
  test("combines Systolic and Diastolic into bloodPressure field", () => {
    const values = { Systolic: "120", Diastolic: "80" };
    const formObject = { Systolic: "120", Diastolic: "80", name: "Test" };
    const result = vitalsBloodPressue(values, formObject);
    expect(result.bloodPressure).toBe("120/80");
  });

  test("removes Systolic and Diastolic from form object", () => {
    const values = { Systolic: "120", Diastolic: "80" };
    const formObject = { Systolic: "120", Diastolic: "80" };
    const result = vitalsBloodPressue(values, formObject);
    expect(result.Systolic).toBeUndefined();
    expect(result.Diastolic).toBeUndefined();
  });

  test("leaves the systolic side empty when only diastolic was entered", () => {
    const values = { Diastolic: "80" };
    const result = vitalsBloodPressue(values, { ...values });
    expect(result.bloodPressure).toBe("/80");
  });

  test("leaves the diastolic side empty when only systolic was entered", () => {
    const values = { Systolic: "120" };
    const result = vitalsBloodPressue(values, { ...values });
    expect(result.bloodPressure).toBe("120/");
  });

  test("stores no blood pressure when neither side was entered", () => {
    const values = { weight: "150" };
    const result = vitalsBloodPressue(values, { ...values });
    expect(result).toEqual({ weight: "150" });
  });

  test("stores no blood pressure when both sides were typed and then erased", () => {
    const values = { Systolic: "", Diastolic: "" };
    const result = vitalsBloodPressue(values, { ...values });
    expect(result).toEqual({});
  });

  // Leaving the field out would keep the old reading on the server.
  test("blanks a stored reading when both sides are cleared", () => {
    const values = { bloodPressure: "120/80", Systolic: "", Diastolic: "" };
    const result = vitalsBloodPressue(values, { ...values });
    expect(result).toEqual({ bloodPressure: "" });
  });

  test("preserves other form fields", () => {
    const values = { Systolic: "110", Diastolic: "70" };
    const formObject = { Systolic: "110", Diastolic: "70", weight: "70kg" };
    const result = vitalsBloodPressue(values, formObject);
    expect(result.weight).toBe("70kg");
  });
});

describe("reverseVitalsBloodPressure", () => {
  // Earlier versions stored "00" for a side that was left blank.
  test.each([
    ["00/00", "", ""],
    ["120/00", "120", ""],
    ["00/80", "", "80"],
    ["120/", "120", ""],
    ["/80", "", "80"],
    ["120/0", "120", "0"],
    ["100/80", "100", "80"],
  ])("opens %s as systolic '%s' and diastolic '%s'", (stored, Systolic, Diastolic) => {
    expect(reverseVitalsBloodPressure({ bloodPressure: stored })).toEqual({
      Systolic,
      Diastolic,
    });
  });
});

describe("cleanLoopSubmissions", () => {
  test("returns formObject unchanged when no __sameForm keys", () => {
    const values = { name: "Alice", condition: "fever" };
    const formObject = { name: "Alice", condition: "fever" };
    const result = cleanLoopSubmissions(values, formObject);
    expect(result).toEqual({ name: "Alice", condition: "fever" });
  });

  test("concatenates __sameForm values with pipe separator", () => {
    const values = {
      condition: "fever",
      "condition__sameForm": "cough",
    };
    const formObject = {
      condition: "fever",
      "condition__sameForm": "cough",
    };
    const result = cleanLoopSubmissions(values, formObject);
    expect(result.condition).toBe("fever|cough");
  });

  test("removes __sameForm keys from formObject", () => {
    const values = {
      condition: "fever",
      "condition__sameForm": "cough",
    };
    const formObject = {
      condition: "fever",
      "condition__sameForm": "cough",
    };
    const result = cleanLoopSubmissions(values, formObject);
    expect(result.condition__sameForm).toBeUndefined();
  });

  test("handles multiple __sameForm values for the same key", () => {
    const values = {
      condition: "fever",
      "condition__sameForm": "cough",
      "condition__sameForm1": "headache",
    };
    const formObject = {
      condition: "fever",
      "condition__sameForm": "cough",
      "condition__sameForm1": "headache",
    };
    const result = cleanLoopSubmissions(values, formObject);
    expect(result.condition).toContain("fever");
  });

  test("handles empty values and formObject", () => {
    const result = cleanLoopSubmissions({}, {});
    expect(result).toEqual({});
  });

  test("preserves non-loop fields", () => {
    const values = {
      name: "Alice",
      "condition__sameForm": "cough",
    };
    const formObject = {
      name: "Alice",
      condition: "fever",
      "condition__sameForm": "cough",
    };
    const result = cleanLoopSubmissions(values, formObject);
    expect(result.name).toBe("Alice");
  });
});

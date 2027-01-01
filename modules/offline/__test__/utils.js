import { storeData } from "@modules/async-storage";
import { randomBytes } from "crypto";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

// Values only need to differ between records, so a random suffix is enough.
const unique = (label) => `${label}-${randomBytes(4).toString("hex")}`;
const objectId = () => randomBytes(12).toString("hex");
const photoUrl = () => `https://example.com/${unique("photo")}.png`;
const pick = (values) => values[Math.floor(Math.random() * values.length)];

const createOfflineUserMockData = async () => {
  const user = {
    objectId: objectId(),
    username: unique("user"),
    firstname: unique("First"),
    lastname: unique("Last"),
    organization: unique("Organization"),
    email: `${unique("user")}@example.com`,
    createdAt: new Date(Date.now() - 86400000),
  };
  await storeData(user, "currentUser");
  return user;
};

const createResidentMockData = (
  numberOfRecords,
  userObjectId,
  householdId = ""
) => {
  const residentArray = [];

  for (let i = 0; i < numberOfRecords; i += 1) {
    const postParams = {
      parseClass: "SurveyData",
      parseUser: userObjectId,
      photoFile: photoUrl(),
      localObject: {
        fname: unique("First"),
        lname: unique("Last"),
        nickname: unique("Nick"),
        dob: String(new Date("1990-01-01")),
        sex: pick(["female", "male"]),
        householdId,
      },
    };

    residentArray.push(postParams);
  }

  return residentArray;
};

const createSupplementaryFormMockData = (
  numberOfRecords,
  surveyeeObjectedId,
  userObjectId,
  numberOfResponses = 5
) => {
  const supplementaryFormArray = [];

  const customFormSpecifications = {
    objectId: objectId(),
    name: `Form ${unique("Name")}`,
    description: unique("Description"),
  };

  const fakeTitles = [
    "waterSourceDrinking",
    "waterSourceOther",
    "problemsWater",
    "receiveWater",
    "timeToGetWater",
    "getsWaterHousehold",
  ];
  const fakeAnswers = [
    "aqueduct",
    "lessThan1",
    ["none"],
    ["adultMale"],
    "moreThan30",
    "no",
    "1,000",
    "yes",
  ];

  const fields = Array(numberOfResponses)
    .fill(0)
    .map(() => ({
      title: pick(fakeTitles),
      answer: pick(fakeAnswers),
    }));

  const localObject = {
    title: customFormSpecifications.name,
    description: customFormSpecifications.description,
    formSpecificationsId: customFormSpecifications.objectId,
    fields,
    surveyingUser: "JJ McCarthy",
    surveyingOrganization: "Michigan",
  };

  for (let i = 0; i < numberOfRecords; i += 1) {
    const postParams = {
      parseParentClassID: surveyeeObjectedId,
      parseParentClass: "SurveyData",
      parseUser: userObjectId,
      parseClass: "FormResults",
      photoFile: TINY_PNG,
      localObject,
    };

    supplementaryFormArray.push(postParams);
  }

  return supplementaryFormArray;
};

const createHouseholdMockData = (numberOfRecords) => {
  const households = [];

  const localObject = {
    latitude: 0,
    longitude: 0,
  };

  for (let i = 0; i < numberOfRecords; i += 1) {
    const postParams = {
      parseClass: "Household",
      localObject,
    };
    households.push(postParams);
  }

  return households;
};

const createAssetMockData = (numberOfRecords, userObjectId) => {
  const assetArray = [];

  for (let i = 0; i < numberOfRecords; i += 1) {
    const postParams = {
      parseClass: "Assets",
      parseUser: userObjectId,
      photoFile: photoUrl(),
      signature: "Asset Signature",
      localObject: {
        name: unique("Asset"),
        location: [18.5, -69.9],
        communityname: unique("City"),
        province: unique("Province"),
        country: "Dominican Republic",
      },
    };

    assetArray.push(postParams);
  }

  return assetArray;
};

const createAssetSupplementaryFormMockData = (
  numberOfRecords,
  assetObjectedId,
  userObjectId,
  numberOfResponses = 5
) => {
  const supplementaryAssetFormArray = [];

  const customFormSpecifications = {
    objectId: objectId(),
    name: `Form ${unique("Name")}`,
    description: unique("Description"),
  };

  const fakeTitles = [
    "waterSourceDrinking",
    "waterSourceOther",
    "problemsWater",
    "receiveWater",
    "timeToGetWater",
    "getsWaterHousehold",
  ];
  const fakeAnswers = [
    "aqueduct",
    "lessThan1",
    ["none"],
    ["adultMale"],
    "moreThan30",
    "no",
    "1,000",
    "yes",
  ];

  const fields = Array(numberOfResponses)
    .fill(0)
    .map(() => ({
      title: pick(fakeTitles),
      answer: pick(fakeAnswers),
    }));

  const localObject = {
    title: customFormSpecifications.name,
    description: customFormSpecifications.description,
    formSpecificationsId: customFormSpecifications.objectId,
    fields,
    surveyingUser: "JJ McCarthy",
    surveyingOrganization: "Michigan",
  };

  for (let i = 0; i < numberOfRecords; i += 1) {
    const postParams = {
      parseParentClassID: assetObjectedId,
      parseParentClass: "Assets",
      parseUser: userObjectId,
      parseClass: "FormAssetResults",
      photoFile: TINY_PNG,
      localObject,
      typeOfForm: "Asset",
    };

    supplementaryAssetFormArray.push(postParams);
  }

  return supplementaryAssetFormArray;
};

export {
  createAssetMockData,
  createAssetSupplementaryFormMockData,
  createHouseholdMockData,
  createOfflineUserMockData,
  createResidentMockData,
  createSupplementaryFormMockData,
};

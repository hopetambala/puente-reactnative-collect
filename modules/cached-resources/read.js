import retrievePuenteAutofillData from "@app/services/aws";
import {
  customMultiParamQueryService,
  customQueryService,
  residentIDQuery,
} from "@app/services/parse/crud";
import getTasks from "@app/services/tasky";
import { getData, storeData } from "@modules/async-storage";
import checkOnlineStatus from "@modules/offline";
import { loadOrganizationScope } from "@modules/organization";
import _ from "lodash";

async function residentQuery(queryParams) {
  const records = await residentIDQuery(queryParams);
  return records;
}

/** Each organization on a user's account once, ignoring case and outer spaces. */
function uniqueOrganizations(users) {
  return _.uniqBy(
    users.map((user) => user.get("organization")).filter(Boolean),
    (organization) => organization.toUpperCase().trim()
  );
}

/** Each community the organization has entered on a resident record. */
async function enteredCommunities(surveyingOrganization) {
  const records = await customQueryService(
    0,
    10000,
    "SurveyData",
    "surveyingOrganization",
    surveyingOrganization
  );
  return _.uniq(_.map(JSON.parse(JSON.stringify(records)), "communityname"))
    .sort()
    .filter(Boolean);
}

/**
 * Save the lists the autofill fields offer. Rejects when they cannot be
 * downloaded, leaving the ones saved before as they were.
 */
async function cacheAutofillData(surveyingOrganization) {
  if (!(await checkOnlineStatus())) return getData("autofill_information");

  const autofillData = await retrievePuenteAutofillData("all"); // City, Communities, ...

  let users;
  try {
    users = await customQueryService(0, 500, "User", "adminVerified", true);
  } catch (error) {
    // The lists from the service are still worth having without the users.
    return storeData(autofillData, "autofill_information");
  }

  if (surveyingOrganization)
    autofillData.CommunitiesUserEntered = await enteredCommunities(surveyingOrganization);
  autofillData.organization = uniqueOrganizations(users);

  return storeData(autofillData, "autofill_information");
}

/**
 * The organization's custom forms. Rejects when they cannot be read, leaving the
 * ones saved before as they were.
 */
function customFormsQuery(surveyingOrganization) {
  return checkOnlineStatus().then(async (online) => {
    if (online) {
      // EVERY string this organization is known by. Form definitions are tagged
      // with whatever string was current when they were made, so matching one
      // hides the rest: in production 17 Puente accounts saw 3 of 33 custom
      // forms and every Rayjon account saw half of 12. A surveyor cannot fill
      // in a form they cannot see.
      const organizationValues = await loadOrganizationScope(surveyingOrganization);
      const parseParams = {
        typeOfForm: "Custom",
        organizations: organizationValues,
      };

      return customMultiParamQueryService(
        "FormSpecificationsV2",
        parseParams,
        5000
      ).then(
        async (forms) => {
          if (forms !== null && forms !== undefined && forms !== "") {
            let activeForms = [];
            JSON.parse(JSON.stringify(forms)).forEach((form) => {
              if (form.active !== "false") {
                activeForms = activeForms.concat([form]);
              }
            });
            await storeData(activeForms, "customForms");
            return activeForms;
          }
          return getData("customForms").then((customForms) => customForms);
        }
      );
    }
    return getData("customForms").then(
      (forms) => forms,
      (error) => console.log(error) // eslint-disable-line
    );
  });
}

function getTasksAsync() {
  return new Promise((resolve, reject) => {
    checkOnlineStatus().then(
      async (online) => {
        if (online) {
          await getTasks().then(
            async (result) => {
              await storeData(result, "tasks");
              resolve(result);
            },
            (error) => {
              reject(error);
            }
          );
        } else {
          getData("tasks").then(
            (tasks) => {
              resolve(tasks);
            },
            (error) => {
              reject(error);
            }
          );
        }
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function assetFormsQuery(surveyingOrganization) {
  return new Promise((resolve, reject) => {
    checkOnlineStatus().then(
      async (online) => {
        if (online) {
      // EVERY string this organization is known by. Form definitions are tagged
      // with whatever string was current when they were made, so matching one
      // hides the rest: in production 17 Puente accounts saw 3 of 33 custom
      // forms and every Rayjon account saw half of 12. A surveyor cannot fill
      // in a form they cannot see.
          const organizationValues = await loadOrganizationScope(surveyingOrganization);
          const parseParams = {
            typeOfForm: "Assets",
            organizations: organizationValues,
          };
          customMultiParamQueryService(
            "FormSpecificationsV2",
            parseParams,
            5000
          ).then(
            (forms) => {
              let activeForms = [];
              JSON.parse(JSON.stringify(forms)).forEach((form) => {
                if (form.active !== "false") {
                  activeForms = activeForms.concat([form]);
                }
              });
              storeData(activeForms, "assetForms");
              resolve(activeForms);
            },
            (error) => {
              reject(error);
            }
          );
        } else {
          getData("assetForms").then(
            (forms) => {
              resolve(forms);
            },
            (error) => {
              reject(error);
            }
          );
        }
      },
      (error) => {
        reject(error);
      }
    );
  });
}

function assetDataQuery(surveyingOrganization) {
  return new Promise((resolve, reject) => {
    checkOnlineStatus().then(
      async (online) => {
        if (online) {
          const organizationValues = await loadOrganizationScope(surveyingOrganization);
          customQueryService(
            0,
            10000,
            "Assets",
            "surveyingOrganization",
            organizationValues
          ).then(
            async (forms) => {
              await storeData(forms, "assetData");
              resolve(JSON.parse(JSON.stringify(forms)));
            },
            (error) => {
              reject(error);
            }
          );
        } else {
          getData("assetData").then(
            (forms) => {
              resolve(forms);
            },
            (error) => {
              reject(error);
            }
          );
        }
      },
      (error) => {
        reject(error);
      }
    );
  });
}

export {
  assetDataQuery,
  assetFormsQuery,
  cacheAutofillData,
  customFormsQuery,
  getTasksAsync,
  residentQuery,
};

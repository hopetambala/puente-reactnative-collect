import { puenteForms } from "@app/domains/DataCollection/formsConfig";
import { CoachmarkOverlay } from "@app/domains/HomeScreen/components/CoachmarkOverlay";
import { UserContext } from "@context/auth.context";
import { FindResidents } from "@impacto-design-system/Extensions";
import { fetchResidentById } from "@impacto-design-system/Extensions/FindResidents/_utils";
import { getData } from "@modules/async-storage";
import I18n from "@modules/i18n";
import checkOnlineStatus from "@modules/offline";
import { createLayoutStyles } from "@modules/theme";
import { useFocusEffect } from "@react-navigation/native";
import React, { useCallback, useContext, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform } from "react-native";
import { useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

function FindRecordsHomeScreen({ navigation, route }) {
  const theme = useTheme();
  const layout = createLayoutStyles(theme);
  const [selectPerson, setSelectPerson] = useState();
  const [surveyee, setSurveyee] = useState({});
  const [surveyingOrganization, setSurveyingOrganization] = useState("");

  const { user } = useContext(UserContext);

  useFocusEffect(
    useCallback(() => {
      getData("currentUser").then((currentUser) => {
        if (!currentUser) return;
        // Stored sessions from older app versions may lack `organization`;
        // without it FindResidents never fetches and the screen looks dead.
        // Fall back to the auth-context user.
        setSurveyingOrganization(
          currentUser.organization || user?.organization || ""
        );
      });

      // Re-fetch the selected resident on focus so that edits to their
      // SurveyData (fname, lname, etc.) are reflected immediately on return.
      if (selectPerson?.objectId) {
        checkOnlineStatus().then((connected) => {
          if (!connected) return;
          fetchResidentById(selectPerson.objectId).then((fresh) => {
            if (fresh) setSelectPerson(fresh);
          });
        });
      }
    }, [user, selectPerson?.objectId])
  );

  // EditForm sets this param when it saves, so the open resident and the list
  // have the new answers even when the refresh above cannot reach the server.
  const savedResident = route?.params?.resident;
  useEffect(() => {
    if (!savedResident) return;
    setSelectPerson((current) =>
      current?.objectId === savedResident.objectId ? savedResident : current
    );
  }, [savedResident]);

  const navigateToNewRecord = (formTag, surveyeePerson) => {
    navigation.navigate("FindRecordsForms", {
      formTag: formTag || "id",
      surveyee: surveyeePerson || surveyee,
    });
  };

  const navigateToRecordHistory = (resident) => {
    const residentParam = resident?.toJSON ? resident.toJSON() : resident;
    if (residentParam && residentParam.objectId) {
      navigation.navigate("ResidentRecordHistory", {
        resident: residentParam,
      });
    }
  };

  return (
    <SafeAreaView
      edges={["top"]}
      style={layout.screenContainer}
    >
      <KeyboardAvoidingView
        enabled
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[layout.screenContainer, { flex: 1 }]}
      >
        <FindResidents
          selectPerson={selectPerson}
          setSelectPerson={setSelectPerson}
          organization={surveyingOrganization}
          puenteForms={puenteForms}
          navigateToNewRecord={navigateToNewRecord}
          navigateToRecordHistory={navigateToRecordHistory}
          surveyee={surveyee}
          setSurveyee={setSurveyee}
        />
      </KeyboardAvoidingView>
      <CoachmarkOverlay
        seenKey="find"
        icon="search-outline"
        title={I18n.t("coachmarks.findTitle")}
        description={I18n.t("coachmarks.findDescription")}
      />
    </SafeAreaView>
  );
}

export default FindRecordsHomeScreen;

import { Button } from "@impacto-design-system/Base";
import FormInput from "@impacto-design-system/Extensions/FormikFields/FormInput";
import Autofill from "@impacto-design-system/Extensions/FormikFields/PaperInputPicker/AutoFill";
import { scrollTargetFor } from "@impacto-design-system/Extensions/FormikFields/PaperInputPicker/AutoFill/interaction";
import TermsModal from "@impacto-design-system/Extensions/TermsModal";
import I18n from "@modules/i18n";
import { loadSelectableOrganizations } from "@modules/organization";
import { spacing, typography } from "@modules/theme";
import { MOTION_TOKENS } from "@modules/utils/animations";
import { CommonActions } from "@react-navigation/native";
import { Formik } from "formik";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { Checkbox, Text, useTheme } from "react-native-paper";
import Animated, { Keyframe } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import * as yup from "yup";

import { UserContext } from "../../../context/auth.context";

// Spec §5.4 STANDARD: form section lifts in on screen mount
const HeaderEntrance = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 10 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }] },
});

const validationSchema = yup.object().shape({
  firstname: yup.string().label("First Name").required(),
  lastname: yup.string().label("Last Name").required(),
  email: yup.string().label("Email").email(),
  phonenumber: yup
    .string()
    .label("Phone Number")
    .min(10, "Seems a bit short.."),
  organization: yup.string().label("Organization").required(),
  password: yup
    .string()
    .label("Password")
    .required()
    .min(4, "Seems a bit short..."),
  password2: yup
    .string()
    .label("Password")
    .required()
    .min(4, "Seems a bit short..."),
});


export default function SignUp({ navigation }) {
  const theme = useTheme();

  // The organization list comes from the Organization class, not the autofill
  // cache: that cache is populated only AFTER login, so a fresh install - the
  // only state a signup screen is ever in - has nothing in it. Failure returns
  // an empty list and the field degrades to free text, which the server still
  // resolves or refuses.
  const [organizationOptions, setOrganizationOptions] = useState([]);
  useEffect(() => {
    let cancelled = false;
    loadSelectableOrganizations().then((names) => {
      if (!cancelled) setOrganizationOptions(names);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [checked, setChecked] = useState(false);
  const [visible, setVisible] = useState(false);
  const [scrollViewScroll, setScrollViewScroll] = useState();

  const scrollRef = useRef(null);
  // Where the Organization field sits in the form. Read from onLayout rather
  // than assumed: the fields above it are translated, so the form's height
  // differs between English, Spanish and Creole.
  const organizationFieldY = useRef(null);

  const measureOrganizationField = useCallback((event) => {
    organizationFieldY.current = event.nativeEvent.layout.y;
  }, []);

  const revealOrganizationField = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: scrollTargetFor(organizationFieldY.current),
      animated: true,
    });
  }, []);

  const { register } = useContext(UserContext);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        checkbox: {
          flex: 1,
          borderRadius: 5,
          marginLeft: spacing.lg,
          backgroundColor: theme.colors.surfaceRaised,
        },
        container: {
          flexDirection: "row",
          marginHorizontal: spacing.xl,
          marginBottom: spacing.sm,
        },
        serviceText: {
          flex: 5,
          ...typography.caption,
          color: theme.colors.textSecondary,
        },
        submitButton: {
          marginHorizontal: spacing.lg,
          marginTop: spacing.sm,
          marginBottom: 100,
        },
        serviceButton: {
          marginHorizontal: spacing.lg,
          marginTop: spacing.sm,
        },
        footerContainer: {
          flexDirection: "row",
          marginLeft: "auto",
          marginRight: "auto",
          backgroundColor: theme.colors.background,
          marginBottom: 35,
        },
        loginText: {
          ...typography.body1,
          color: theme.colors.onSurface,
          marginTop: "auto",
          marginBottom: "auto",
        },
      }),
    [theme]
  );

  return (
    <KeyboardAvoidingView
      enabled
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ backgroundColor: theme.colors.background, flex: 1 }}
    >
      {/* flex: 1 is load-bearing. Without it this View sizes to its content, so
          the ScrollView inside it never receives a bounded viewport and
          KeyboardAvoidingView has no height to give back when the keyboard
          opens - the form simply extends underneath it. Every field above
          Organization is reachable by scrolling anyway, which is why this went
          unnoticed until the last field on the form grew a dropdown. */}
      <View style={{ flex: 1 }}>
        <Animated.View
          entering={HeaderEntrance.duration(MOTION_TOKENS.duration.base)}
        >
          <Button
            icon="arrow-left"
            onPress={() => navigation.navigate("Sign In")}
            buttonText={I18n.t("global.back")}
            style={[styles.serviceButton, { marginTop: 60 }]}
          />
        </Animated.View>
        <ScrollView
          ref={scrollRef}
          style={{ backgroundColor: theme.colors.background }}
          // "handled", not "never". With "never" every tap while the keyboard is
          // up is consumed to dismiss it and NEVER reaches the child - so the
          // organization autocomplete needed two taps to select anything, which
          // read as an unclickable dropdown. "handled" lets a child that
          // handles the tap receive it, and still dismisses on taps that hit
          // nothing.
          keyboardShouldPersistTaps="handled"
          scrollEnabled={scrollViewScroll}
        >
          <SafeAreaView style={{ marginTop: 50, marginBottom: 150 }}>
            <Formik
              initialValues={{
                firstname: "",
                lastname: "",
                email: "",
                phonenumber: "",
                password: "",
                password2: "",
                organization: "",
              }}
              onSubmit={(values, actions) => {
                if (!checked) {
                  alert(I18n.t("signUp.errorTerms")); // eslint-disable-line
                  actions.setSubmitting(false);
                } else if (values.password !== values.password2) {
                  alert(I18n.t("signUp.errorPassword")); // eslint-disable-line
                  actions.setSubmitting(false);
                } else {
                  register(values)
                    .then(() => {
                      // Signup successful - navigate to SignIn
                      actions.setSubmitting(false);
                      navigation.dispatch(
                        CommonActions.reset({
                          index: 0,
                          routes: [{ name: "Sign In", params: { registered: true } }],
                        })
                      );
                    })
                    .catch((error) => {
                      // Signup failed - show detailed error and stay on form
                      actions.setSubmitting(false);
                      console.log(`Signup Error: ${error.code} ${error.message}`); // eslint-disable-line
                      
                      // Map Parse signup error codes to localized user-friendly messages
                      let errorMessage = I18n.t("signUp.usernameError");
                      
                      // 202/203 = username/email already taken
                      // 200/201 = missing username/password
                      if (error.code === 202 || error.code === 203) {
                        errorMessage = I18n.t("signUp.usernameError");
                      } else if (error.code === 200 || error.code === 201) {
                        errorMessage = I18n.t("signUp.usernameError");
                      } else if (error.message) {
                        errorMessage = error.message;
                      }
                      
                      alert(errorMessage); // eslint-disable-line
                    });
                }
              }}
              validationSchema={validationSchema}
            >
              {(formikProps) => (
                <>
                  <FormInput
                    label={I18n.t("signUp.firstName")}
                    formikProps={formikProps}
                    formikKey="firstname"
                    placeholder={I18n.t("signUp.placeholders.firstName")}
                    autoFocus
                  />
                  <FormInput
                    label={I18n.t("signUp.lastName")}
                    formikProps={formikProps}
                    formikKey="lastname"
                    placeholder={I18n.t("signUp.placeholders.lastName")}
                  />
                  <FormInput
                    label={I18n.t("signUp.email")}
                    formikProps={formikProps}
                    formikKey="email"
                    placeholder={I18n.t("signUp.placeholders.email")}
                  />
                  <FormInput
                    label={I18n.t("signUp.phoneNumber")}
                    formikProps={formikProps}
                    formikKey="phonenumber"
                    placeholder={I18n.t("signUp.placeholders.phoneNumber")}
                    keyboardType="numeric"
                  />
                  <FormInput
                    label={I18n.t("signUp.password")}
                    formikProps={formikProps}
                    formikKey="password"
                    placeholder={I18n.t("signUp.placeholders.password")}
                    secureTextEntry
                  />
                  <FormInput
                    label={I18n.t("signUp.password2")}
                    formikProps={formikProps}
                    formikKey="password2"
                    placeholder={I18n.t("signUp.placeholders.password")}
                    secureTextEntry
                  />
                  {/* Measured so focusing it can scroll it clear of the
                      keyboard. Organization is the last field on the form, so
                      its suggestion list opens exactly where the keyboard is. */}
                  <View onLayout={measureOrganizationField}>
                  <Autofill
                    testID="signup-organization"
                    parameter="organization"
                    formikProps={formikProps}
                    formikKey="organization"
                    label="signUp.organization"
                    translatedLabel={I18n.t("signUp.organization")}
                    scrollViewScroll={scrollViewScroll}
                    setScrollViewScroll={setScrollViewScroll}
                    theme={theme}
                    options={organizationOptions}
                    onFocus={revealOrganizationField}
                  />
                  </View>
                  <Button
                    onPress={() => setVisible(true)}
                    buttonText={I18n.t("signUp.termsOfService.view")}
                    style={styles.serviceButton}
                  />
                  <View style={styles.container}>
                    <Text style={styles.serviceText}>
                      {I18n.t("signUp.termsOfService.acknoledgement")}
                    </Text>
                    <View style={styles.checkbox}>
                      <Checkbox
                        disabled={false}
                        color={theme.colors.primary}
                        status={checked ? "checked" : "unchecked"}
                        onPress={() => {
                          setChecked(!checked);
                        }}
                      />
                    </View>
                  </View>
                  {formikProps.isSubmitting ? (
                    <ActivityIndicator />
                  ) : (
                    <Button
                      disabled={formikProps.isSubmitting}
                      onPress={formikProps.handleSubmit}
                      buttonText={I18n.t("signUp.submit")}
                      style={styles.serviceButton}
                    />
                  )}

                  <TermsModal visible={visible} setVisible={setVisible} />
                </>
              )}
            </Formik>
          </SafeAreaView>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}



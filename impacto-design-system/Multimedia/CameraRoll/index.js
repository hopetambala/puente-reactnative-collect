import I18n from "@modules/i18n";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Button, Text, useTheme } from "react-native-paper";

export default function UseCameraRoll({ formikProps, formikKey, setImage }) {
  const { colors } = useTheme();
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    (async () => {
      if (Platform.OS !== "web") {
        await ImagePicker.requestMediaLibraryPermissionsAsync().then(
          (status) => {
            if (status.status !== "granted") {
              // await Permissions.askAsync(Permissions.CAMERA_ROLL)
              alert(I18n.t("camera.sorryAlert")); // eslint-disable-line
            }
          },
          (error) => {
            console.log(error); // eslint-disable-line
          }
        );
        // const { status } = await Permissions.getAsync(Permissions.CAMERA_ROLL)
      }
    })();
  }, []);

  const pickImage = async () => {
    setHasError(false);
    setIsLoading(true);

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [4, 3],
        // Same as the camera. At full quality Android runs out of memory
        // preparing a very large photo.
        quality: 0.8,
        base64: true,
      });

      if (result.canceled) return;

      const [photo] = result.assets;
      if (!photo.base64) throw new Error("The photo has no image data");

      setImage(photo.uri);
      formikProps.setFieldValue(
        formikKey,
        `data:image/jpg;base64,${photo.base64}`
      );
    } catch (error) {
      console.warn("Gallery photo error:", error); // eslint-disable-line
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Button onPress={pickImage} disabled={isLoading} loading={isLoading}>
        {I18n.t("camera.useImage")}
      </Button>
      {hasError && (
        <View testID="gallery-photo-error">
          <Text
            accessibilityRole="alert"
            style={{ color: colors.error, textAlign: "center" }}
          >
            {I18n.t("camera.photoError")}
          </Text>
        </View>
      )}
    </View>
  );
}

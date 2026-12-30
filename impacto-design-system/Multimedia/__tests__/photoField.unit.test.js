/**
 * The photo question as a surveyor uses it: PaperInputPicker with the real
 * camera and camera-roll components, and only the native modules stubbed. Each
 * test asserts the two things that must agree: the value the form will submit
 * and the picture on screen.
 */
import PaperInputPicker from "@impacto-design-system/Extensions/FormikFields/PaperInputPicker";
import I18n from "@modules/i18n";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import React from "react";
import { Image } from "react-native";

const mockTakePictureAsync = jest.fn();

// The global setup swaps this component for a plain text input.
jest.unmock("@impacto-design-system/Extensions/FormikFields/PaperInputPicker");

jest.mock("expo-camera", () => {
  // eslint-disable-next-line global-require
  const mockReact = require("react");
  return {
    CameraView: mockReact.forwardRef((props, ref) => {
      mockReact.useImperativeHandle(ref, () => ({
        takePictureAsync: mockTakePictureAsync,
      }));
      return null;
    }),
    useCameraPermissions: jest.fn(),
  };
});

jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const GRANTED = { granted: true, canAskAgain: true, status: "granted" };
const DENIED = { granted: false, canAskAgain: false, status: "denied" };

const picked = (name) => ({
  canceled: false,
  assets: [{ uri: `file:///${name}.jpg`, base64: name, type: "image" }],
});
const CANCELED = { canceled: true, assets: null };

let submitted;

function PhotoQuestion() {
  const [values, setValues] = React.useState({});
  submitted = values;
  return (
    <PaperInputPicker
      data={{
        label: "identificationForm.photoAssessment",
        fieldType: "photo",
        formikKey: "photoFile",
      }}
      formikProps={{
        values,
        errors: {},
        handleChange: () => jest.fn(),
        handleBlur: () => jest.fn(),
        setFieldValue: (key, value) =>
          setValues((previous) => ({ ...previous, [key]: value })),
      }}
    />
  );
}

const shownPhotos = () =>
  screen.UNSAFE_queryAllByType(Image).map(({ props }) => props.source.uri);

const press = async (element) => {
  await act(async () => {
    fireEvent.press(element);
  });
};

// The paper mock renders a Button as a bare host element, not as Text.
const button = (label) =>
  screen.UNSAFE_getByProps({ type: "button", children: I18n.t(label) });

const openCamera = () => press(button("paperButton.takePhoto"));

const takePhoto = async (name) => {
  mockTakePictureAsync.mockResolvedValueOnce({
    uri: `file:///${name}.jpg`,
    base64: name,
  });
  await press(screen.getByTestId("take-picture-button"));
};

const chooseFromGallery = async (result) => {
  ImagePicker.launchImageLibraryAsync.mockResolvedValueOnce(result);
  await press(button("camera.useImage"));
};

beforeEach(async () => {
  jest.clearAllMocks();
  useCameraPermissions.mockReturnValue([GRANTED, jest.fn()]);
  ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
    status: "granted",
  });
  render(<PhotoQuestion />);
  await act(async () => {});
});

describe("taking a photo", () => {
  it("keeps the photo on the form after Done", async () => {
    await openCamera();
    await takePhoto("camera");
    await press(screen.getByTestId("done-button"));

    expect(submitted.photoFile).toBe("data:image/jpg;base64,camera");
    expect(shownPhotos()).toEqual(["file:///camera.jpg"]);
  });

  it("Retake clears the photo and goes back to the camera", async () => {
    await openCamera();
    await takePhoto("blurry");
    await press(screen.getByTestId("retake-button"));

    expect(submitted.photoFile).toBeNull();
    expect(screen.getByTestId("take-picture-button")).toBeTruthy();

    await takePhoto("sharp");
    await press(screen.getByTestId("done-button"));

    expect(submitted.photoFile).toBe("data:image/jpg;base64,sharp");
    expect(shownPhotos()).toEqual(["file:///sharp.jpg"]);
  });

  it("closing the no-access screen keeps a photo chosen earlier", async () => {
    await chooseFromGallery(picked("gallery"));
    useCameraPermissions.mockReturnValue([DENIED, jest.fn()]);
    await openCamera();
    await press(screen.getByTestId("permission-denied-close-button"));

    expect(submitted.photoFile).toBe("data:image/jpg;base64,gallery");
    expect(shownPhotos()).toEqual(["file:///gallery.jpg"]);
  });
});

describe("choosing a photo from the gallery", () => {
  it("puts the chosen photo on the form", async () => {
    await chooseFromGallery(picked("gallery"));

    expect(submitted.photoFile).toBe("data:image/jpg;base64,gallery");
    expect(shownPhotos()).toEqual(["file:///gallery.jpg"]);
  });

  it("changes nothing when cancelled with no photo", async () => {
    await chooseFromGallery(CANCELED);

    expect(submitted).toEqual({});
    expect(shownPhotos()).toEqual([]);
  });

  it("keeps the current photo when cancelled", async () => {
    await openCamera();
    await takePhoto("camera");
    await press(screen.getByTestId("done-button"));
    await chooseFromGallery(CANCELED);

    expect(submitted.photoFile).toBe("data:image/jpg;base64,camera");
    expect(shownPhotos()).toEqual(["file:///camera.jpg"]);
  });

  it("offers photos only, since a video has no image data to store", async () => {
    await chooseFromGallery(CANCELED);

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ["images"], base64: true })
    );
  });
});

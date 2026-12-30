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
// What the app passed to the camera on screen, or null when none is mounted.
let mockCameraProps = null;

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
      mockReact.useEffect(() => {
        mockCameraProps = props;
        return () => {
          mockCameraProps = null;
        };
      });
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

// expo-camera reports these from native code, some time after it mounts.
const cameraStarts = () =>
  act(async () => {
    mockCameraProps.onCameraReady();
  });
const cameraFailsToStart = () =>
  act(async () => {
    mockCameraProps.onMountError({ message: "Camera could not be started" });
  });

const openCamera = () => press(button("paperButton.takePhoto"));

const shutterDisabled = () =>
  screen.getByTestId("take-picture-button").props.disabled;

const takePhoto = async (name) => {
  mockTakePictureAsync.mockResolvedValueOnce({
    uri: `file:///${name}.jpg`,
    base64: name,
  });
  // A native button ignores presses while disabled; fireEvent does not.
  expect(shutterDisabled()).toBe(false);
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
    await cameraStarts();
    await takePhoto("camera");
    await press(screen.getByTestId("done-button"));

    expect(submitted.photoFile).toBe("data:image/jpg;base64,camera");
    expect(shownPhotos()).toEqual(["file:///camera.jpg"]);
  });

  it("Retake clears the photo and goes back to the camera", async () => {
    await openCamera();
    await cameraStarts();
    await takePhoto("blurry");
    await press(screen.getByTestId("retake-button"));

    expect(submitted.photoFile).toBeNull();
    expect(screen.getByTestId("take-picture-button")).toBeTruthy();

    await cameraStarts();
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

// A capture requested before the camera is bound never settles on Android, so
// the shutter must not be pressable until the camera says it is ready.
describe("before the camera is ready", () => {
  it("holds the shutter until the camera starts", async () => {
    await openCamera();
    expect(shutterDisabled()).toBe(true);

    await cameraStarts();
    expect(shutterDisabled()).toBe(false);
  });

  it("holds it again after Retake, which starts a new camera", async () => {
    await openCamera();
    await cameraStarts();
    await takePhoto("blurry");
    await press(screen.getByTestId("retake-button"));
    expect(shutterDisabled()).toBe(true);

    await cameraStarts();
    expect(shutterDisabled()).toBe(false);
  });

  it("stays usable after a flip, which iOS never reports as ready", async () => {
    await openCamera();
    await cameraStarts();
    await press(screen.getByTestId("flip-camera-button"));

    expect(mockCameraProps.facing).toBe("front");
    expect(shutterDisabled()).toBe(false);
  });
});

describe("when the camera cannot start", () => {
  it("says so, and Try Again starts a new camera", async () => {
    await openCamera();
    await cameraFailsToStart();

    expect(screen.getByTestId("camera-error-ui")).toHaveTextContent(
      new RegExp(I18n.t("camera.mountError"))
    );
    expect(screen.queryByTestId("take-picture-button")).toBeNull();
    expect(mockCameraProps).toBeNull();

    await press(screen.getByTestId("camera-error-retry-button"));
    expect(screen.queryByTestId("camera-error-ui")).toBeNull();
    expect(shutterDisabled()).toBe(true);

    await cameraStarts();
    await takePhoto("second-try");
    await press(screen.getByTestId("done-button"));
    expect(submitted.photoFile).toBe("data:image/jpg;base64,second-try");
  });

  it("holds the shutter on the new camera when a working one fails", async () => {
    await openCamera();
    await cameraStarts();
    await cameraFailsToStart();
    await press(screen.getByTestId("camera-error-retry-button"));

    expect(shutterDisabled()).toBe(true);
  });

  it("can be closed, keeping a photo chosen earlier", async () => {
    await chooseFromGallery(picked("gallery"));
    await openCamera();
    await cameraFailsToStart();
    await press(screen.getByTestId("camera-error-close-button"));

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
    await cameraStarts();
    await takePhoto("camera");
    await press(screen.getByTestId("done-button"));
    await chooseFromGallery(CANCELED);

    expect(submitted.photoFile).toBe("data:image/jpg;base64,camera");
    expect(shownPhotos()).toEqual(["file:///camera.jpg"]);
  });

  // At full quality a large photo outgrows the memory Android gives an app
  // while it is being prepared, and an ordinary one is stored bigger than it was.
  it("asks for the photo at the camera's quality, not full quality", async () => {
    await chooseFromGallery(CANCELED);

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ quality: 0.8 })
    );
  });

  it("offers photos only, since a video has no image data to store", async () => {
    await chooseFromGallery(CANCELED);

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ["images"], base64: true })
    );
  });
});

// A large photo takes seconds to prepare after the gallery closes. Without a
// sign of it, a surveyor submits the form before the photo is on it.
describe("while a chosen photo is being prepared", () => {
  const galleryButton = () => button("camera.useImage");

  it.each([
    ["the photo is ready", (finish) => finish.resolve(picked("large"))],
    ["the photo fails", (finish) => finish.reject(new Error("Out of memory"))],
    ["the gallery is cancelled", (finish) => finish.resolve(CANCELED)],
  ])("the gallery button is busy until %s", async (_, end) => {
    const finish = {};
    ImagePicker.launchImageLibraryAsync.mockReturnValueOnce(
      new Promise((resolve, reject) => {
        Object.assign(finish, { resolve, reject });
      })
    );
    await press(galleryButton());
    expect(galleryButton().props.disabled).toBe(true);

    await act(async () => end(finish));
    expect(galleryButton().props.disabled).toBe(false);
  });
});

describe("when the chosen photo cannot be added", () => {
  const photoError = () => screen.queryByTestId("gallery-photo-error");

  const galleryFails = async () => {
    ImagePicker.launchImageLibraryAsync.mockRejectedValueOnce(
      new Error("Out of memory")
    );
    await press(button("camera.useImage"));
  };

  it("says so and leaves the form without a photo", async () => {
    await galleryFails();

    expect(photoError()).toHaveTextContent(I18n.t("camera.photoError"));
    expect(submitted).toEqual({});
    expect(shownPhotos()).toEqual([]);
  });

  it("treats a photo with no image data the same way", async () => {
    await chooseFromGallery({
      canceled: false,
      assets: [{ uri: "file:///empty.jpg", base64: null, type: "image" }],
    });

    expect(photoError()).toHaveTextContent(I18n.t("camera.photoError"));
    expect(submitted).toEqual({});
    expect(shownPhotos()).toEqual([]);
  });

  it("keeps a photo chosen earlier", async () => {
    await chooseFromGallery(picked("first"));
    await galleryFails();

    expect(photoError()).toBeTruthy();
    expect(submitted.photoFile).toBe("data:image/jpg;base64,first");
    expect(shownPhotos()).toEqual(["file:///first.jpg"]);
  });

  it("takes the message away once another photo is chosen", async () => {
    await chooseFromGallery(picked("first"));
    await galleryFails();
    await chooseFromGallery(picked("second"));

    expect(photoError()).toBeNull();
    expect(submitted.photoFile).toBe("data:image/jpg;base64,second");
    expect(shownPhotos()).toEqual(["file:///second.jpg"]);
  });

  it("has its own wording in English, Spanish and Haitian Creole", () => {
    const { locale: before } = I18n;
    const wordings = ["en", "es", "hk"].map((locale) => {
      I18n.locale = locale;
      return I18n.t("camera.photoError");
    });
    I18n.locale = before;

    // A missing entry shows as "[missing ...]" or falls back to English.
    expect(wordings.join()).not.toMatch(/missing/i);
    expect(new Set(wordings).size).toBe(3);
  });
});

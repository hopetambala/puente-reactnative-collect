import {
  deleteAttachments,
  loadAttachments,
  storeAttachments,
  uploadSizeOf,
} from "@modules/offline/queue/attachments";
import { File, mockFiles } from "expo-file-system";

const photo = "p".repeat(150000);
const record = {
  photoFile: photo,
  localObject: {
    fname: "Ana",
    fields: [{ title: "photo", answer: photo }, { title: "age", answer: 4 }],
    householdId: null,
  },
};

describe("photos waiting to sync", () => {
  beforeEach(() => mockFiles.clear());
  afterEach(() => jest.restoreAllMocks());

  it("go into files and come back exactly as they were, wherever they are in the record", async () => {
    const stored = storeAttachments(record);

    expect(JSON.stringify(stored).length).toBeLessThan(1000);
    expect(mockFiles.size).toBe(2);
    expect(await loadAttachments(JSON.parse(JSON.stringify(stored)))).toEqual(record);
  });

  it("are counted in the size of the upload", () => {
    expect(uploadSizeOf(storeAttachments(record))).toBeGreaterThan(300000);
  });

  it("are deleted with their record", () => {
    deleteAttachments(storeAttachments(record));

    expect(mockFiles.size).toBe(0);
  });

  it("do not stop the rest of the record from syncing if the file is gone", async () => {
    const stored = storeAttachments(record);
    mockFiles.clear();

    const loaded = JSON.parse(JSON.stringify(await loadAttachments(stored)));

    expect(loaded).not.toHaveProperty("photoFile");
    expect(loaded.localObject.fname).toBe("Ana");
  });

  it("make the record wait if the file is there but cannot be read", async () => {
    const stored = storeAttachments(record);
    jest.spyOn(File.prototype, "text").mockRejectedValue(new Error("busy"));

    await expect(loadAttachments(stored)).rejects.toThrow("busy");
  });

  it("leave nothing behind, and report the error, if the phone is full", () => {
    const write = File.prototype.write; // eslint-disable-line prefer-destructuring
    jest
      .spyOn(File.prototype, "write")
      .mockImplementationOnce(function first(content) { write.call(this, content); })
      .mockImplementationOnce(() => { throw new Error("no space left"); });

    expect(() => storeAttachments(record)).toThrow("no space left");
    expect(mockFiles.size).toBe(0);
  });
});

import { generateRandomID } from "@modules/utils";
import { Directory, File, Paths } from "expo-file-system";

// Photos wait in files, not in the queue itself. A whole queue is one
// AsyncStorage row and Android cannot read back a row over about 2 MB: it
// accepts the write, then every later read of that queue fails, so nothing in
// it can be listed, synced or discarded.
const MAX_INLINE_CHARS = 20000;

// Only the file NAME is stored. iOS moves the document folder on app updates,
// so a saved absolute path would stop resolving.
const folder = () => new Directory(Paths.document, "offline-attachments");
const fileFor = (name) => new File(folder(), name);

const isReference = (value) => typeof value?.queuedFile === "string";

const mapValues = (value, change) => {
  const changed = change(value);
  if (changed !== value) return changed;
  if (Array.isArray(value)) return value.map((item) => mapValues(item, change));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapValues(item, change)])
    );
  }
  return value;
};

const referencesIn = (record) => {
  const found = [];
  mapValues(record, (value) => {
    if (isReference(value)) found.push(value);
    return value;
  });
  return found;
};

// Best effort: a leftover file wastes space, but no record depends on it.
const deleteAttachments = (record, mayDelete = () => true) =>
  referencesIn(record).forEach(({ queuedFile }) => {
    if (!mayDelete(queuedFile)) return;
    try {
      const file = fileFor(queuedFile);
      if (file.exists) file.delete();
    } catch (error) {
      console.error("deleteAttachments: could not delete", queuedFile, error); // eslint-disable-line no-console
    }
  });

/** Move every oversized string in a record into its own file. */
const storeAttachments = (record) => {
  const written = [];
  try {
    return mapValues(record, (value) => {
      if (typeof value !== "string" || value.length <= MAX_INLINE_CHARS) return value;
      folder().create({ intermediates: true, idempotent: true });
      const reference = {
        queuedFile: `${Date.now()}-${generateRandomID()}.txt`,
        length: value.length,
      };
      written.push(reference);
      // Not `write`: since SDK 58 it returns before the photo is on the phone, and
      // a full phone would go unnoticed.
      fileFor(reference.queuedFile).writeSync(value);
      return reference;
    });
  } catch (error) {
    deleteAttachments(written);
    throw error;
  }
};

/**
 * Put the stored strings back for upload. A file that no longer exists is left
 * out, so the rest of the record can still sync; one that exists but cannot be
 * read throws, so the record waits instead of uploading without its photo.
 */
const loadAttachments = async (record) => {
  const contents = new Map();
  await Promise.all(
    referencesIn(record).map(async ({ queuedFile }) => {
      const file = fileFor(queuedFile);
      if (file.exists) contents.set(queuedFile, await file.text());
    })
  );
  return mapValues(record, (value) =>
    isReference(value) ? contents.get(value.queuedFile) : value
  );
};

/** Characters a record takes up in an upload, counting its stored files. */
const uploadSizeOf = (record) =>
  referencesIn(record).reduce(
    (total, { length }) => total + (length || 0),
    JSON.stringify(record).length
  );

export { deleteAttachments, loadAttachments, storeAttachments, uploadSizeOf };

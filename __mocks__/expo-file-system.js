/* eslint-disable max-classes-per-file */
// In-memory stand-in for the phone's document folder.
const mockFiles = new Map();

const join = (parts) => parts.map((part) => part.uri ?? part).join("/");

class Directory {
  constructor(...parts) {
    this.uri = join(parts);
  }

  // eslint-disable-next-line class-methods-use-this
  create() {}
}

class File {
  constructor(...parts) {
    this.uri = join(parts);
  }

  get exists() {
    return mockFiles.has(this.uri);
  }

  // Since SDK 58 `write` finishes later, like the real one: code that does not
  // wait for it must not find the file.
  async write(content) {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    mockFiles.set(this.uri, content);
  }

  writeSync(content) {
    mockFiles.set(this.uri, content);
  }

  async text() {
    if (!this.exists) throw new Error(`no such file: ${this.uri}`);
    return mockFiles.get(this.uri);
  }

  delete() {
    mockFiles.delete(this.uri);
  }
}

module.exports = { Directory, File, mockFiles, Paths: { document: { uri: "document" } } };

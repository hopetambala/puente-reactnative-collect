import { getData, storeData } from "@modules/async-storage";
import {
  loadOrganizationScope,
  loadOrganizationScopeCached,
  loadSelectableOrganizations,
  organizationMatchValues,
} from "@modules/organization";

jest.mock("@modules/async-storage", () => ({
  getData: jest.fn(),
  storeData: jest.fn(),
}));

const DR = {
  objectId: "o1",
  name: "DR Missions",
  shortCode: "dr-missions",
  aliases: ["DR Missions", "DRMT"],
};

describe("organizationMatchValues", () => {
  it("returns every string the organization's records may carry", () => {
    // Records store the string that was COLLECTED. In production DR Missions
    // has 11 rows under "DR Missions" and 611 under "DRMT", so filtering on one
    // string shows a surveyor 1% of their own organization's data — and two DR
    // Missions accounts see zero records because their account string is
    // "Dominican Republic Mission Team".
    expect(organizationMatchValues("DR Missions", [DR]).sort()).toEqual([
      "DR Missions",
      "DRMT",
    ]);
  });

  it("finds the whole set from any alias, not only the canonical name", () => {
    expect(organizationMatchValues("DRMT", [DR]).sort()).toEqual([
      "DR Missions",
      "DRMT",
    ]);
  });

  it("falls back to the literal string when nothing resolves", () => {
    expect(organizationMatchValues("Peace Corps", [DR])).toEqual(["Peace Corps"]);
  });
});

describe("loadOrganizationScope", () => {
  const makeParse = (records, { fail = false } = {}) => ({
    Query: function Query() {
      const q = {
        select: () => q,
        limit: () => q,
        find: async () => {
          if (fail) throw new Error("offline");
          return records;
        },
      };
      return q;
    },
  });

  const record = {
    id: "o1",
    get: (k) => ({
      name: "DR Missions",
      shortCode: "dr-missions",
      aliases: ["DR Missions", "DRMT"],
housing: null,
    }[k]),
  };

  beforeEach(() => {
    getData.mockReset();
    storeData.mockReset();
  });

  it("caches the organization set so it survives going offline", async () => {
    // Collect is offline-first. A scope that only works with a connection would
    // narrow every surveyor's records the moment they lose signal, which is
    // most of the time in the field.
    const values = await loadOrganizationScope("DRMT", makeParse([record]));

    expect(values.sort()).toEqual(["DR Missions", "DRMT"]);
    expect(storeData).toHaveBeenCalled();
  });

  it("uses the cached set when the lookup fails", async () => {
    getData.mockResolvedValue([DR]);

    const values = await loadOrganizationScope("DRMT", makeParse([], { fail: true }));

    expect(values.sort()).toEqual(["DR Missions", "DRMT"]);
  });

  it("narrows rather than blanks when there is no cache and no network", async () => {
    getData.mockResolvedValue(null);

    const values = await loadOrganizationScope("DRMT", makeParse([], { fail: true }));

    expect(values).toEqual(["DRMT"]);
  });
});

describe("a blank organization must not inherit the junk bucket", () => {
  // The internal-test organization carries an empty string among its aliases in
  // production, so a blank account organization folds to "" and MATCHES it —
  // handing 11 accounts the 343 records of a bucket that is not theirs.
  const INTERNAL = {
    objectId: "o9",
    name: "Internal / test",
    shortCode: "internal-test",
    aliases: ["", "testORG", "Company A"],
  };

  it.each(["", "   ", null, undefined])("does not resolve %p", (blank) => {
    expect(organizationMatchValues(blank, [INTERNAL])).toEqual([blank]);
  });
});


describe("loadSelectableOrganizations", () => {
  // The signup screen's organization field has been a bare text box since
  // January 2022: cacheAutofillData returns the enclosing function instead of
  // the array, JSON.stringify drops the function-valued property, and the read
  // then throws on undefined and is swallowed. That cache is also populated
  // only AFTER login, so a fresh install has nothing on the signup screen -
  // the exact moment the list is for.
  //
  // This reads the Organization class directly. It has public read, so it
  // works before anyone is signed in.
  const parseStub = (records, { shouldThrow } = {}) => {
    function Query() {
      this.select = () => this;
      this.limit = () => this;
      this.find = () =>
        (shouldThrow ? Promise.reject(new Error("offline")) : Promise.resolve(records));
    }
    return { Query };
  };

  const rec = (name, shortCode, active = true) => ({
    id: shortCode,
    get: (k) => ({ name, shortCode, active }[k]),
  });

  beforeEach(() => {
    getData.mockReset();
    storeData.mockReset();
  });

  it("returns the canonical names, sorted for scanning", async () => {
    const Parse = parseStub([
      rec("Solea Water", "solea"),
      rec("Cevicos", "cevicos"),
      rec("Puente", "puente"),
    ]);

    const names = await loadSelectableOrganizations(Parse);

    expect(names).toEqual(["Cevicos", "Puente", "Solea Water"]);
  });

  it("omits an inactive organization, which must not be offered to a new account", async () => {
    const Parse = parseStub([rec("Live Org", "live"), rec("Retired Org", "retired", false)]);

    expect(await loadSelectableOrganizations(Parse)).toEqual(["Live Org"]);
  });

  it("omits an organization whose name is not a real name", async () => {
    // A signup once sent an option object, which became an Organization named
    // "[object Object]". Offered here, anyone who picks it is filed under no
    // real organization. Same exclusion Manage's picker applies.
    const Parse = parseStub([
      rec("Puente", "puente"),
      rec("[object Object]", "object-object"),
      rec("   ", "blank"),
    ]);

    expect(await loadSelectableOrganizations(Parse)).toEqual(["Puente"]);
  });

  it("drops a junk name from a list cached before it was filtered", async () => {
    // Offline, the list comes from the cache, which an older build may have
    // written with the junk name in it.
    getData.mockResolvedValue(["[object Object]", "Puente"]);
    const Parse = parseStub([], { shouldThrow: true });

    expect(await loadSelectableOrganizations(Parse)).toEqual(["Puente"]);
  });

  it("omits the internal-test organization", async () => {
    // Same exclusion Manage's picker applies. It is a junk bucket, not a
    // partner, and offering it to a real signup is how records end up there.
    const Parse = parseStub([rec("Internal / test", "internal-test"), rec("Real", "real")]);

    expect(await loadSelectableOrganizations(Parse)).toEqual(["Real"]);
  });

  it("falls back to the cached set when the read fails", async () => {
    // Signing up in a batey with no signal is the normal case, not the edge.
    getData.mockResolvedValue(["Cached Org"]);
    const Parse = parseStub([], { shouldThrow: true });

    expect(await loadSelectableOrganizations(Parse)).toEqual(["Cached Org"]);
  });

  it("returns an empty list rather than throwing when there is no cache either", async () => {
    // The field degrades to free text, which is exactly today's behaviour.
    // Throwing here would break the whole signup screen.
    getData.mockResolvedValue(null);
    const Parse = parseStub([], { shouldThrow: true });

    expect(await loadSelectableOrganizations(Parse)).toEqual([]);
  });
});

/**
 * loadOrganizationScopeCached — RED-GREEN TDD
 *
 * `loadOrganizationScope` queries the Organization class on EVERY call and only
 * reads its AsyncStorage cache when that query fails. That is right for the
 * deliberate cache-populate paths, which run once and should get fresh aliases.
 *
 * It is wrong for resident search, which calls it on every debounced keystroke:
 * it turned a one-round-trip search into two, and the second one fetches a
 * table of organizations that changes maybe monthly. On the connection this app
 * exists to work on, that doubles the latency of every search a surveyor types.
 *
 * The alias set is already persisted by every populate path, so search reads it
 * and only goes to the network when there is nothing cached at all.
 */
describe("loadOrganizationScopeCached", () => {
  const makeParse = (records, { onFind } = {}) => ({
    Query: function Query() {
      const q = {
        select: () => q,
        limit: () => q,
        find: async () => {
          if (onFind) onFind();
          return records;
        },
      };
      return q;
    },
  });

  const cachedOrgs = [
    { objectId: "o1", name: "DR Missions", shortCode: "dr-missions", aliases: ["DR Missions", "DRMT"] },
  ];

  beforeEach(() => {
    getData.mockReset();
    storeData.mockReset();
  });

  it("resolves the alias set from cache without touching the network", async () => {
    getData.mockResolvedValue(cachedOrgs);
    let hits = 0;
    const parse = makeParse([], { onFind: () => { hits += 1; } });

    const values = await loadOrganizationScopeCached("DRMT", parse);

    expect(values.sort()).toEqual(["DR Missions", "DRMT"]);
    expect(hits).toBe(0);
  });

  it("falls back to the network the first time, when nothing is cached yet", async () => {
    getData.mockResolvedValue(null);
    let hits = 0;
    const record = {
      id: "o1",
      get: (k) => ({ name: "DR Missions", shortCode: "dr-missions", aliases: ["DR Missions", "DRMT"] }[k]),
    };
    const parse = makeParse([record], { onFind: () => { hits += 1; } });

    const values = await loadOrganizationScopeCached("DRMT", parse);

    expect(values.sort()).toEqual(["DR Missions", "DRMT"]);
    expect(hits).toBe(1);
  });

  it("never blanks the scope when both cache and network fail", async () => {
    getData.mockRejectedValue(new Error("storage unavailable"));
    const parse = {
      Query: function Query() {
        const q = { select: () => q, limit: () => q, find: async () => { throw new Error("offline"); } };
        return q;
      },
    };

    await expect(loadOrganizationScopeCached("DRMT", parse)).resolves.toEqual(["DRMT"]);
  });
});

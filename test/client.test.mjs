import assert from "node:assert/strict";
import test from "node:test";

// Load the browser client module through a minimal module-loader shim.
let definition;
globalThis.window = {
  __ModuleLoader__: {
    load(value) {
      definition = value;
    },
  },
};
await import("../client.js");
delete globalThis.window;

const react = {
  createElement: (...args) => args,
  useState: (value) => [value, () => {}],
  useEffect: () => {},
};
const plugin = definition.factory((id) => {
  if (id === "react") return react;
  throw new Error(`unexpected require: ${id}`);
});

function loadCatalogsFor(remote, ctxGet) {
  const registrations = [];
  const ctx = {
    configForms: { get: (name) => ({ name }) },
    slots: {
      inject: (name, callback) => callback(),
      register: (entry, component) => {
        registrations.push({ entry, component });
        return () => {};
      },
    },
    remote,
    uiWorkspace: {},
    get: ctxGet,
  };
  plugin.apply(ctx);
  return registrations[0].entry.inject().loadCatalogs;
}

const catalogValue = {
  default: { provider: "p", model: "m" },
  groups: [{ id: "p", name: "Provider P", models: [{ id: "m", name: "Model M" }] }],
  failures: [],
};
const permissionValue = {
  options: [{ value: "workspace-write", name: "Workspace write", description: "write here" }],
};

test("client settings page reads the model catalog from remote.models on DSH 0.3", async () => {
  let legacyCalls = 0;
  const loadCatalogs = loadCatalogsFor({
    models: {
      async catalog() {
        return { ok: true, value: catalogValue };
      },
    },
    session: {
      async modelCatalog() {
        legacyCalls += 1;
        throw new Error("remote.session.modelCatalog was removed in DSH 0.3");
      },
    },
    permissionPresets: {
      async catalog() {
        return { ok: true, value: permissionValue };
      },
    },
  });
  const result = await loadCatalogs();
  assert.equal(legacyCalls, 0);
  assert.deepEqual(result.models, [
    { provider: "p", providerName: "Provider P", model: "m", name: "Model M" },
  ]);
  assert.deepEqual(result.perms, [
    { value: "workspace-write", name: "Workspace write", description: "write here" },
  ]);
});

test("client settings page falls back to remote.session.modelCatalog on DSH 0.2", async () => {
  let legacyCalls = 0;
  const loadCatalogs = loadCatalogsFor({
    session: {
      async modelCatalog() {
        legacyCalls += 1;
        return { ok: true, value: catalogValue };
      },
    },
    permissionPresets: {
      async catalog() {
        return { ok: true, value: permissionValue };
      },
    },
  });
  const result = await loadCatalogs();
  assert.equal(legacyCalls, 1);
  assert.deepEqual(result.models, [
    { provider: "p", providerName: "Provider P", model: "m", name: "Model M" },
  ]);
  assert.deepEqual(result.perms, [
    { value: "workspace-write", name: "Workspace write", description: "write here" },
  ]);
});

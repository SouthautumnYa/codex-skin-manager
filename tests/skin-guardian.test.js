const test = require("node:test");
const assert = require("node:assert/strict");
const { createSkinGuardian } = require("../electron/skin-guardian");

function createGuard(status, options = {}) {
  const calls = [];
  const guardian = createSkinGuardian({
    getStatus: async () => status,
    reapply: async (...args) => calls.push(args),
    schedule: () => 1,
    cancel: () => {},
    ...options,
  });
  return { guardian, calls };
}

const activeTheme = { id: "yuexin-miao", name: "月薪喵" };

test("skin guardian leaves a verified active session alone", async () => {
  const { guardian, calls } = createGuard({
    activeTheme,
    paused: false,
    codexRunning: true,
    sessionVerified: true,
    running: true,
  });

  assert.deepEqual(await guardian.runOnce(), { action: "healthy" });
  assert.equal(calls.length, 0);
});

test("skin guardian leaves an ordinary Codex launch untouched", async () => {
  const detected = [];
  const { guardian, calls } = createGuard(
    {
      activeTheme,
      paused: false,
      codexRunning: true,
      sessionVerified: false,
      running: false,
    },
    { onManualCodexDetected: (context) => detected.push(context) },
  );

  const result = await guardian.runOnce();
  assert.equal(result.action, "manual-codex-detected");
  assert.equal(calls.length, 0);
  assert.equal(detected[0].activeTheme.id, "yuexin-miao");
});

test("skin guardian waits for a normal future Codex launch", async () => {
  const { guardian, calls } = createGuard({
    activeTheme,
    paused: false,
    codexRunning: false,
    sessionVerified: false,
    running: false,
  });

  assert.deepEqual(await guardian.runOnce(), { action: "waiting-for-codex" });
  assert.equal(calls.length, 0);
});

test("skin guardian launches the active theme after a login start", async () => {
  const { guardian, calls } = createGuard({
    activeTheme,
    paused: false,
    codexRunning: false,
    sessionVerified: false,
    running: false,
  });

  guardian.start({ launchAtLogin: true });
  const result = await guardian.runOnce();
  guardian.stop();
  assert.equal(result.action, "recovered");
  assert.deepEqual(calls, [["yuexin-miao", { restart: false }]]);
  assert.equal(result.launchedAtLogin, true);
});

test("skin guardian respects a paused skin", async () => {
  const { guardian, calls } = createGuard({
    activeTheme,
    paused: true,
    codexRunning: true,
    sessionVerified: false,
    running: false,
  });

  assert.deepEqual(await guardian.runOnce(), { action: "idle" });
  assert.equal(calls.length, 0);
});

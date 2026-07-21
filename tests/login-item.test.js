const test = require("node:test");
const assert = require("node:assert/strict");
const {
  LOGIN_ITEM_ARGS,
  resolveLoginItemPath,
  isStartupShortcutForApp,
  isLegacyDreamSkinStartupShortcut,
  isLegacyDreamSkinRegistryLoginItem,
} = require("../electron/login-item");

test("portable login startup uses the durable outer executable", () => {
  const portable = "C:\\fixtures\\月薪喵 Codex 皮肤管家-便携版.exe";
  assert.equal(
    resolveLoginItemPath({
      portableExecutableFile: portable,
      executablePath: "C:\\fixtures\\temporary\\月薪喵 Codex 皮肤管家.exe",
      exists: (candidate) => candidate === portable,
    }),
    portable,
  );
});

test("installed builds retain Electron's executable path for login startup", () => {
  const executable = "C:\\fixtures\\月薪喵 Codex 皮肤管家\\月薪喵 Codex 皮肤管家.exe";
  assert.equal(resolveLoginItemPath({ executablePath: executable }), executable);
});

test("startup shortcut must target the selected executable and tray argument", () => {
  const executable = "C:\\fixtures\\月薪喵 Codex 皮肤管家.exe";
  assert.equal(isStartupShortcutForApp({ target: executable, args: LOGIN_ITEM_ARGS.join(" ") }, executable), true);
  assert.equal(isStartupShortcutForApp({ target: executable, args: "" }, executable), false);
  assert.equal(isStartupShortcutForApp({ target: "C:\\other.exe", args: LOGIN_ITEM_ARGS.join(" ") }, executable), false);
});

test("only the known previous Dream Skin startup shortcut is migrated", () => {
  assert.equal(
    isLegacyDreamSkinStartupShortcut({
      target: "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
      args: '-File "C:\\fixtures\\codex-dream-skin\\scripts\\tray-dream-skin.ps1"',
    }),
    true,
  );
  assert.equal(
    isLegacyDreamSkinStartupShortcut({
      target: "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
      args: "-File C:\\fixtures\\user-script.ps1",
    }),
    false,
  );
});

test("only an old manager tray registry value is removed during migration", () => {
  assert.equal(
    isLegacyDreamSkinRegistryLoginItem(
      "C:\\fixtures\\codex-skin-manager\\release\\1.0.8\\final\\manager.exe --tray",
    ),
    true,
  );
  assert.equal(isLegacyDreamSkinRegistryLoginItem("C:\\Tools\\other-manager.exe --tray"), false);
  assert.equal(isLegacyDreamSkinRegistryLoginItem("C:\\fixtures\\codex-skin-manager\\manager.exe"), false);
});

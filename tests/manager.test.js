const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const manager = require("../engine/manager");

const { normalizeZipEntry, sanitizeThemePayload, inspectThemePackage } = manager.__test;

test("normalizes only relative zip entries", () => {
  assert.equal(normalizeZipEntry("theme/theme.json"), "theme/theme.json");
  assert.equal(normalizeZipEntry("theme\\art.png"), "theme/art.png");
  assert.equal(normalizeZipEntry("../theme.json"), null);
  assert.equal(normalizeZipEntry("C:/theme.json"), null);
  assert.equal(normalizeZipEntry("/theme.json"), null);
  assert.equal(normalizeZipEntry("theme//art.png"), null);
});

test("sanitizes theme controls and clamps focal points", () => {
  const theme = sanitizeThemePayload({
    name: "  测试主题  ",
    appearance: "unknown",
    accent: "#12abEF",
    focusX: 9,
    focusY: -2,
  });
  assert.equal(theme.name, "测试主题");
  assert.equal(theme.appearance, "auto");
  assert.equal(theme.palette.accent, "#12ABEF");
  assert.equal(theme.art.focusX, 1);
  assert.equal(theme.art.focusY, 0);
  assert.throws(() => sanitizeThemePayload({ name: "" }), /主题名称/);
});

test("accepts the safe image-only theme package format", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ymskin-test-"));
  const packagePath = path.join(folder, "sample.ymskin");
  try {
    const zip = new AdmZip();
    zip.addFile("theme.json", Buffer.from(JSON.stringify({ name: "测试", image: "art.png" }), "utf8"));
    zip.addFile("art.png", Buffer.from([137, 80, 78, 71, 1]));
    zip.writeZip(packagePath);
    const inspected = inspectThemePackage(packagePath);
    assert.equal(inspected.manifest.name, "测试");
    assert.equal(inspected.extension, ".png");
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("bundled Dream Skin runtime and 月薪喵 theme are complete", () => {
  const root = path.resolve(__dirname, "..");
  for (const relative of [
    "runtime/codex-dream-skin/scripts/start-dream-skin.ps1",
    "runtime/codex-dream-skin/scripts/restore-dream-skin.ps1",
    "runtime/codex-dream-skin/scripts/manager-api.ps1",
    "runtime/codex-dream-skin/scripts/manager-install.ps1",
    "runtime/codex-dream-skin/assets/dream-skin.css",
    "runtime/codex-dream-skin/assets/default-garden-cat.png",
    "themes/yuexin-miao/theme.json",
    "themes/yuexin-miao/background.png",
    "assets/monthly-cat-icon.png",
    "月薪喵 Codex 皮肤管家.vbs",
  ]) {
    assert.equal(fs.existsSync(path.join(root, relative)), true, relative);
  }
  const launcher = fs.readFileSync(path.join(root, "月薪喵 Codex 皮肤管家.vbs"), "utf8");
  assert.match(launcher, /shell\.Run command, 0, False/);
  assert.match(launcher, /where node\.exe/);
  assert.doesNotMatch(launcher, /D:\\nodejs/i);
  const defaultTheme = JSON.parse(fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "assets", "theme.json"), "utf8"));
  assert.equal(defaultTheme.id, "preset-garden-cat");
  assert.equal(defaultTheme.image, "default-garden-cat.png");
});

test("theme apply releases the UI before status refresh work", () => {
  const root = path.resolve(__dirname, "..");
  const renderer = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  const rendererApply = renderer.match(/async function applyTheme[\s\S]*?\n}\n\nasync function exportTheme/);
  const backendApply = backend.match(/async function applyTheme[\s\S]*?\n}\n\nasync function setPaused/);

  assert.ok(rendererApply, "renderer apply function should exist");
  assert.ok(backendApply, "backend apply function should exist");
  assert.match(rendererApply[0], /setBusy\(false\);\n  }\n  if \(applied\) refreshInBackground\(\);/);
  assert.doesNotMatch(rendererApply[0], /await refresh\(\{ quiet: true \}\)/);
  assert.match(backendApply[0], /return \{ ok: true, activeTheme \};/);
  assert.doesNotMatch(backendApply[0], /return getStatus\(\);/);
  assert.match(backendApply[0], /completion: "exit"/);
  assert.match(backend, /const completion = options\.completion === "exit" \? "exit" : "close";/);
  assert.match(backend, /child\.once\(completion, settle\);/);
});

test("theme rename is wired through the guarded runtime path", () => {
  const root = path.resolve(__dirname, "..");
  const renderer = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const markup = fs.readFileSync(path.join(root, "src", "index.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "src", "styles.css"), "utf8");
  const preload = fs.readFileSync(path.join(root, "electron", "preload.js"), "utf8");
  const main = fs.readFileSync(path.join(root, "electron", "main.js"), "utf8");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  const api = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "scripts", "manager-api.ps1"), "utf8");

  assert.match(renderer, /openRenameDialog\(theme\)/);
  assert.match(renderer, /dialog\.showModal\(\)/);
  assert.doesNotMatch(renderer, /window\.prompt/);
  assert.match(markup, /<dialog id="renameDialog"/);
  assert.match(markup, /id="renameThemeName"/);
  assert.match(styles, /\.rename-dialog::backdrop/);
  assert.match(renderer, /api\.renameTheme\(theme\.id, name\)/);
  assert.match(preload, /renameTheme: \(themeId, name\) => ipcRenderer\.invoke\("manager:rename-theme", themeId, name\)/);
  assert.match(main, /handle\("manager:rename-theme", \(_event, themeId, name\) => manager\.renameTheme\(themeId, name\)\)/);
  assert.match(backend, /api\("rename-theme", \{ ThemeId: themeId, Name: sanitizeThemeName\(name\) \}\)/);
  assert.match(api, /'rename-theme' \{/);
  assert.match(api, /Write-DreamSkinTheme -ThemeDirectory \$saved\.Directory/);
});

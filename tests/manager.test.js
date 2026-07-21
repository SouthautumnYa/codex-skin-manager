const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const manager = require("../engine/manager");

const { normalizeZipEntry, sanitizeThemePayload, inspectThemePackage, hasInstallMarker } = manager.__test;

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
  assert.equal(theme.schemaVersion, 3);
  assert.equal(theme.palette.accent, "#12ABEF");
  assert.equal(theme.art.focusX, 1);
  assert.equal(theme.art.focusY, 0);
  assert.equal(sanitizeThemePayload({ name: "空值测试", art: { intensity: null } }).art.intensity, null);
  assert.throws(() => sanitizeThemePayload({ name: "" }), /主题名称/);
});

test("checks the lightweight installation marker without launching a status probe", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ymskin-marker-"));
  try {
    assert.equal(hasInstallMarker(folder), false);
    fs.writeFileSync(path.join(folder, "config.before-dream-skin.toml"), "[ui]\n", "utf8");
    assert.equal(hasInstallMarker(folder), true);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("preserves the v3 palette, copy, and composition controls", () => {
  const theme = sanitizeThemePayload({
    name: "虚空哥特副本",
    appearance: "dark",
    brandSubtitle: "VOID COPY",
    tagline: "给复杂工作留一处安静的空间。",
    statusText: "READY",
    quote: "BUILD IN THE QUIET",
    palette: {
      accent: "#c8a55a",
      background: "#0d0d0e",
      panel: "#171513",
      panelAlt: "#211d18",
      accentAlt: "#e3c27a",
      secondary: "#15120f",
      highlight: "#241b16",
      text: "#f3ead7",
      muted: "#b5a386",
      line: "#6d5938",
    },
    art: { focusX: 0.72, focusY: 0.48, safeArea: "left", taskMode: "banner", intensity: 0.3 },
  });

  assert.equal(theme.palette.background, "#0D0D0E");
  assert.equal(theme.palette.panelAlt, "#211D18");
  assert.equal(theme.palette.line, "#6D5938");
  assert.equal(theme.art.safeArea, "left");
  assert.equal(theme.art.taskMode, "banner");
  assert.equal(theme.art.intensity, 0.3);
  assert.equal(theme.brandSubtitle, "VOID COPY");
  assert.equal(theme.quote, "BUILD IN THE QUIET");
});

test("sanitizes poster-home controls without allowing arbitrary layout values", () => {
  const theme = sanitizeThemePayload({
    name: "玫瑰首页",
    home: {
      layout: "poster",
      title: "我们该构建什么？",
      eyebrow: "专属定制首页皮肤",
      subtitle: "与灵感一起，用灵感创造无限可能。",
      badge: "CODEX APP 限定版",
      cardStyle: "glass",
    },
  });

  assert.equal(theme.home.layout, "poster");
  assert.equal(theme.home.title, "我们该构建什么？");
  assert.equal(theme.home.cardStyle, "glass");
  assert.equal(sanitizeThemePayload({ name: "回退首页", home: { layout: "unknown", cardStyle: "neon" } }).home.layout, "classic");
  assert.equal(sanitizeThemePayload({ name: "回退首页", home: { layout: "unknown", cardStyle: "neon" } }).home.cardStyle, "soft");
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
    "themes/void-gothic/theme.json",
    "themes/void-gothic/background.png",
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
  const voidTheme = JSON.parse(fs.readFileSync(path.join(root, "themes", "void-gothic", "theme.json"), "utf8"));
  assert.equal(voidTheme.id, "void-gothic");
  assert.equal(voidTheme.schemaVersion, 2);
  assert.equal(voidTheme.art.taskMode, "banner");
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
  assert.doesNotMatch(backendApply[0], /api\("status"\)/);
  assert.match(backendApply[0], /if \(!hasInstallMarker\(\)\)/);
  assert.match(backendApply[0], /completion: "exit"/);
  assert.match(backend, /const completion = options\.completion === "exit" \? "exit" : "close";/);
  assert.match(backend, /child\.once\(completion, settle\);/);
});

test("theme writes return promptly without duplicate synchronous status reads", () => {
  const root = path.resolve(__dirname, "..");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  const create = backend.match(/async function createTheme[\s\S]*?\n}\n\nfunction normalizeZipEntry/);
  const remove = backend.match(/async function deleteTheme[\s\S]*?\n}\n\nasync function renameTheme/);

  assert.ok(create, "createTheme should exist");
  assert.ok(remove, "deleteTheme should exist");
  assert.match(create[0], /const createdTheme = await api\("create-theme"/);
  assert.match(create[0], /return \{ theme: createdTheme \};/);
  assert.doesNotMatch(create[0], /getStatus\(\)/);
  assert.match(remove[0], /const result = await api\("delete-theme"/);
  assert.match(remove[0], /deletedThemeId/);
  assert.doesNotMatch(remove[0], /getStatus\(\)/);
  assert.match(remove[0], /themeCache = themeCache\.filter/);
});

test("tray refreshes are deferred and can reuse verified apply data", () => {
  const root = path.resolve(__dirname, "..");
  const main = fs.readFileSync(path.join(root, "electron", "main.js"), "utf8");
  const apply = main.match(/async function applyFromUi[\s\S]*?\n}\n\nasync function restoreFromUi/);
  const restore = main.match(/async function restoreFromUi[\s\S]*?\n}\n\nasync function trayAction/);

  assert.ok(apply, "applyFromUi should exist");
  assert.ok(restore, "restoreFromUi should exist");
  assert.match(main, /function scheduleTrayRefresh\(status = null\)/);
  assert.match(main, /if \(trayRefreshTimer\) return;/);
  assert.match(main, /trayRefreshTimer = setTimeout/);
  assert.match(main, /async function rebuildTrayMenu\(statusSnapshot = null\)/);
  assert.match(main, /if \(!status\) \{\s*try \{\s*status = await manager\.getStatus\(\);/);
  assert.match(apply[0], /scheduleTrayRefresh\(\{ activeTheme: result\.activeTheme, paused: false, running: true \}\)/);
  assert.doesNotMatch(apply[0], /rebuildTrayMenu\(/);
  assert.match(restore[0], /scheduleTrayRefresh\(\);/);
  assert.doesNotMatch(restore[0], /await rebuildTrayMenu\(/);
});

test("status probe lock is shown as an explicit waiting state", () => {
  const root = path.resolve(__dirname, "..");
  const renderer = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const styles = fs.readFileSync(path.join(root, "src", "styles.css"), "utf8");
  const main = fs.readFileSync(path.join(root, "electron", "main.js"), "utf8");
  const markup = fs.readFileSync(path.join(root, "src", "index.html"), "utf8");
  assert.match(renderer, /function renderUnavailableStatus\(error, retry = null\)/);
  assert.match(renderer, /function isSkinOperationBusy\(error\)/);
  assert.match(renderer, /const STATUS_RETRY_DELAYS_MS/);
  assert.match(renderer, /function scheduleStatusRetry\(\)/);
  assert.match(renderer, /void refresh\(\{ quiet: true, retrying: true \}\)\.catch\(\(\) => \{\}\);/);
  assert.match(renderer, /renderUnavailableStatus\(error, retry\);/);
  assert.match(renderer, /另一项皮肤操作正在进行，已自动为你重试/);
  assert.match(renderer, /function setPreviewImage\(image, themeId, alt\)/);
  assert.match(renderer, /container\?\.classList\.add\("image-unavailable"\)/);
  assert.match(styles, /\.preview-media > img\[src=""\]/);
  assert.match(styles, /\.app-shell \{[^}]*min-height: 0/);
  assert.match(styles, /\.workspace \{[^}]*min-height: 0/);
  assert.match(styles, /\.page \{[^}]*overflow-y: auto/);
  assert.match(main, /function qaScrollPosition\(\)/);
  assert.match(main, /function qaWaitMs\(\)/);
  assert.match(main, /function qaReportPath\(\)/);
  assert.match(main, /app\.exit\(process\.exitCode \|\| 0\)/);
  assert.match(main, /page\.scrollTop = page\.scrollHeight/);
  assert.match(main, /scrollable: visible\.scrollHeight > visible\.clientHeight \+ 1/);
  assert.match(main, /startSkinGuardian\(\)/);
  assert.match(main, /PORTABLE_EXECUTABLE_FILE/);
  assert.match(main, /portable: Boolean\(process\.env\.PORTABLE_EXECUTABLE_FILE\)/);
  assert.match(main, /shell\.writeShortcutLink/);
  assert.match(main, /getAutoStartState\(\)/);
  assert.match(main, /removeLegacyLoginItem\(\)/);
  assert.match(main, /removeLegacyStartupShortcut\(\)/);
  assert.match(main, /function migrateLegacyAutoStart\(\)/);
  assert.match(main, /const removedLegacyLoginItem = removeLegacyLoginItem\(\);/);
  assert.match(main, /const removedLegacyStartupShortcut = removeLegacyStartupShortcut\(\);/);
  assert.match(main, /setAutoStart\(true\)/);
  assert.match(main, /LEGACY_LOGIN_ITEM_REGISTRY_KEY/);
  assert.match(main, /reg\.exe", \["delete", LEGACY_LOGIN_ITEM_REGISTRY_KEY/);
  assert.match(markup, /开机自启动/);
});

test("fresh bundled-theme seeding is serial and status reads do not take the writer lock", () => {
  const root = path.resolve(__dirname, "..");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  const api = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "scripts", "manager-api.ps1"), "utf8");
  const themeStore = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "scripts", "theme-windows.ps1"), "utf8");

  assert.match(backend, /for \(const sourceDirectory of BUNDLED_THEME_ROOTS\) \{\s*await api\("seed-theme", \{ SourceDirectory: sourceDirectory \}\);/);
  assert.doesNotMatch(backend, /Promise\.all\(\s*BUNDLED_THEME_ROOTS\.map/);
  assert.match(api, /\$readOnlyCommand = \$Command -in @\('status', 'list-themes'\)/);
  assert.match(api, /if \(\$readOnlyCommand\) \{[\s\S]*?\$paths = Get-DreamSkinThemePaths -StateRoot \$StateRoot/);
  assert.match(api, /\$operationLock = Enter-DreamSkinOperationLock[\s\S]*?Initialize-DreamSkinThemeStore/);
  assert.match(api, /Get-ManagerThemeRecords -Paths \$paths -ReadOnly -SkipImageMetadata/);
  assert.match(themeStore, /\[switch\]\$ReadOnly/);
  assert.match(themeStore, /if \(\$ReadOnly\) \{[\s\S]*?Assert-DreamSkinNoReparseComponents -Path \$paths\.Saved/);
});

test("public promo renderer is reproducible without a local screenshot path", () => {
  const root = path.resolve(__dirname, "..");
  const renderer = fs.readFileSync(path.join(root, "promo-video", "render.ps1"), "utf8");
  const readme = fs.readFileSync(path.join(root, "promo-video", "README.md"), "utf8");

  assert.match(renderer, /default-garden-cat\.png/);
  assert.doesNotMatch(renderer, /[A-Za-z]:\\\\Users\\/i);
  assert.doesNotMatch(renderer, /clipboard-/i);
  assert.match(readme, /仓库内可发布素材/);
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

test("v3 theme editor and runtime keep poster layout and custom palette values safe", () => {
  const root = path.resolve(__dirname, "..");
  const markup = fs.readFileSync(path.join(root, "src", "index.html"), "utf8");
  const renderer = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  const preload = fs.readFileSync(path.join(root, "electron", "preload.js"), "utf8");
  const main = fs.readFileSync(path.join(root, "electron", "main.js"), "utf8");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  const runtime = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "assets", "renderer-inject.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "assets", "dream-skin.css"), "utf8");
  const injector = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "scripts", "injector.mjs"), "utf8");
  const api = fs.readFileSync(path.join(root, "runtime", "codex-dream-skin", "scripts", "manager-api.ps1"), "utf8");

  assert.match(markup, /data-style-preset="void-gothic"/);
  assert.match(markup, /data-style-preset="rose-poster"/);
  assert.match(markup, /id="themeIntensity"/);
  assert.match(markup, /name="safeArea" value="center"/);
  assert.match(markup, /name="taskMode" value="banner"/);
  assert.match(markup, /name="homeLayout" value="poster"/);
  assert.match(markup, /id="homePosterTitle"/);
  assert.match(markup, /id="autoPaletteEnabled"/);
  assert.match(markup, /id="btnRefreshPalette"/);
  assert.match(renderer, /const STYLE_PRESETS/);
  assert.match(renderer, /background: document\.getElementById\("themeBackground"\)\.value/);
  assert.match(renderer, /function updateHomeLayoutControls\(\)/);
  assert.match(renderer, /function analyzeSelectedImagePalette\(\)/);
  assert.match(renderer, /function applyImagePalette\(result\)/);
  assert.match(renderer, /homeLayout: formData\.get\("homeLayout"\)/);
  assert.match(renderer, /const created = await api\.createTheme\(payload\);/);
  assert.match(renderer, /const applied = await api\.apply\(theme\.id\);/);
  assert.match(renderer, /function removeThemeLocally\(themeId\)/);
  assert.match(preload, /analyzeImagePalette: \(filePath\) => ipcRenderer\.invoke\("manager:analyze-image-palette", filePath\)/);
  assert.match(main, /analyzeNativeImagePalette/);
  assert.match(main, /handle\("manager:analyze-image-palette"/);
  assert.match(backend, /schemaVersion: 3/);
  assert.match(backend, /homeCardStyle/);
  assert.match(backend, /"banner", "off", "auto"/);
  assert.match(runtime, /const PALETTE_PROPERTIES/);
  assert.match(runtime, /syncHomeNote/);
  assert.match(runtime, /syncHomePoster/);
  assert.match(runtime, /syncHomePosterThumbnail/);
  assert.match(runtime, /HOME_POSTER_THUMB_ID/);
  assert.match(runtime, /automaticSafeArea/);
  assert.match(runtime, /hasUnsafePaletteContrast/);
  assert.match(runtime, /contrastRatio\(paletteSurface, paletteText\) < 3\.5/);
  assert.doesNotMatch(runtime, /heading\.querySelector\("button, a, input, textarea, select"\)/);
  assert.match(runtime, /findHomeLayout/);
  assert.match(runtime, /dream-home-suggestions-slot/);
  assert.match(runtime, /dream-home-poster/);
  assert.match(css, /dream-home-hero-frame/);
  assert.match(css, /dream-home-suggestions-slot/);
  assert.match(css, /dream-home-poster/);
  assert.match(css, /dream-home-poster-thumb/);
  assert.match(css, /dream-home-title-with-project/);
  assert.match(css, /group\/application-menu-top-bar/);
  assert.match(injector, /const PALETTE_KEYS/);
  assert.match(injector, /art\.intensity/);
  assert.match(injector, /homeLayout/);
  assert.match(injector, /homeCardStyle/);
  assert.match(injector, /home-poster-thumb/);
  assert.match(api, /Test-ManagerBundledThemeId/);
  assert.match(api, /void-gothic/);
});

test("packaged builds resolve external runtime resources before app.asar paths", () => {
  const root = path.resolve(__dirname, "..");
  const backend = fs.readFileSync(path.join(root, "engine", "manager.js"), "utf8");
  assert.match(backend, /fs\.existsSync\(path\.join\(process\.resourcesPath, "runtime"\)\)/);
  assert.match(backend, /BUNDLED_THEME_ROOTS/);
});

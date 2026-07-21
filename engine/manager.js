const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn, execFileSync } = require("child_process");
const AdmZip = require("adm-zip");

const JSON_MARKER = "__YMSM_JSON__";
const MAX_PACKAGE_BYTES = 32 * 1024 * 1024;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MAX_THEME_JSON_BYTES = 64 * 1024;
const STATUS_TIMEOUT_MS = 15000;
const INSTALL_MARKER_NAME = "config.before-dream-skin.toml";

function toRealResourcePath(value) {
  if (!value || typeof value !== "string") return value;
  return value
    .replace(/[\\/]app\.asar([\\/])/g, `${path.sep}app.asar.unpacked$1`)
    .replace(/[\\/]app\.asar$/g, `${path.sep}app.asar.unpacked`);
}

function resolveRoot() {
  if (process.resourcesPath && process.versions?.electron) {
    // electron-builder places runtime resources beside app.asar in production.
    // Prefer that location first, then retain compatibility with older builds
    // that used app.asar.unpacked.
    if (fs.existsSync(path.join(process.resourcesPath, "runtime"))) return process.resourcesPath;
    const unpacked = path.join(process.resourcesPath, "app.asar.unpacked");
    if (fs.existsSync(path.join(unpacked, "runtime"))) return unpacked;
  }
  return toRealResourcePath(path.resolve(__dirname, ".."));
}

const ROOT = resolveRoot();
const RUNTIME_ROOT = toRealResourcePath(path.join(ROOT, "runtime", "codex-dream-skin"));
const SCRIPTS_ROOT = path.join(RUNTIME_ROOT, "scripts");
const BUNDLED_THEME_IDS = new Set(["yuexin-miao", "void-gothic"]);
const BUNDLED_THEME_ROOTS = [...BUNDLED_THEME_IDS].map((id) =>
  toRealResourcePath(path.join(ROOT, "themes", id)),
);
const STATE_ROOT = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
  "CodexDreamSkin",
);

let seedPromise = null;
let themeCache = [];
let operationQueue = Promise.resolve();

function enqueue(task) {
  const next = operationQueue.then(task, task);
  operationQueue = next.catch(() => {});
  return next;
}

function assertFile(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`${label}不存在：${filePath}`);
  }
  return filePath;
}

// The runtime uses this marker to record a reversible initial installation.
// Reading it locally avoids launching a full status probe (Codex, CDP and
// theme enumeration) before every theme switch.
function hasInstallMarker(stateRoot = STATE_ROOT) {
  try {
    return fs.statSync(path.join(stateRoot, INSTALL_MARKER_NAME)).isFile();
  } catch {
    return false;
  }
}

function findPowerShell() {
  const candidates = [
    process.env.YUEXIN_MIAO_PWSH,
    "pwsh.exe",
    path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate) && fs.existsSync(candidate)) return candidate;
    try {
      const found = execFileSync("where.exe", [candidate], {
        windowsHide: true,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      })
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      if (found) return found;
    } catch {}
  }
  throw new Error("未找到 PowerShell 7 或 Windows PowerShell。");
}

function runPowerShell(scriptName, args = [], options = {}) {
  const scriptPath = assertFile(path.join(SCRIPTS_ROOT, scriptName), "运行脚本");
  const shell = findPowerShell();
  const timeoutMs = options.timeoutMs || 150000;
  // Most commands return a JSON response on stdout, so they must wait for the
  // stdio pipes to close. The skin launcher is different: it deliberately
  // backgrounds the long-running injector, which can keep those inherited
  // pipes alive after PowerShell itself has finished successfully.
  const completion = options.completion === "exit" ? "exit" : "close";
  const commandArgs = [
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    scriptPath,
    ...args.map(String),
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(shell, commandArgs, {
      cwd: RUNTIME_ROOT,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer = null;
    const releasePipes = () => {
      for (const stream of [child.stdout, child.stderr]) {
        try {
          stream?.destroy();
        } catch {}
      }
    };
    const settle = (code, signal) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      // When waiting for the direct process exit, no caller consumes its
      // output. Destroy the inherited streams so a background injector
      // cannot leave handles behind in the Electron main process.
      if (completion === "exit") releasePipes();
      if (code === 0) return resolve({ stdout, stderr });
      const detail = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
      const signalSuffix = signal ? `（${signal}）` : "";
      reject(new Error(detail || `操作失败，退出码 ${code ?? "未知"}${signalSuffix}。`));
    };
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      releasePipes();
      try {
        child.kill();
      } catch {}
      reject(new Error(`操作超时（${Math.round(timeoutMs / 1000)} 秒）。`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      releasePipes();
      reject(error);
    });
    child.once(completion, settle);
  });
}

function parseApiResult(stdout) {
  const line = String(stdout || "")
    .split(/\r?\n/)
    .reverse()
    .find((item) => item.startsWith(JSON_MARKER));
  if (!line) throw new Error("管理运行时没有返回有效结果。");
  try {
    return JSON.parse(line.slice(JSON_MARKER.length));
  } catch {
    throw new Error("管理运行时返回了无效 JSON。");
  }
}

async function api(command, values = {}, timeoutMs) {
  const args = ["-Command", command];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === "") continue;
    args.push(`-${key}`, String(value));
  }
  const result = await runPowerShell("manager-api.ps1", args, { timeoutMs });
  return parseApiResult(result.stdout);
}

async function ensureBundledThemes() {
  const missing = [...BUNDLED_THEME_IDS].filter((id) =>
    !fs.existsSync(path.join(STATE_ROOT, "themes", id, "theme.json")),
  );
  if (!missing.length) return;
  if (!seedPromise) {
    // manager-api serializes theme-store writes with a named mutex. Seed the
    // built-ins in order so a fresh profile never races its own first launch.
    seedPromise = (async () => {
      for (const sourceDirectory of BUNDLED_THEME_ROOTS) {
        await api("seed-theme", { SourceDirectory: sourceDirectory });
      }
    })().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}

async function listThemes() {
  await ensureBundledThemes();
  const result = await api("list-themes");
  themeCache = Array.isArray(result.themes) ? result.themes : [];
  return themeCache;
}

async function getStatus() {
  await ensureBundledThemes();
  // Status is informational and must never hold the UI hostage behind the
  // launch timeout used by mutating Dream Skin operations.
  const status = await api("status", {}, STATUS_TIMEOUT_MS);
  themeCache = Array.isArray(status.themes) ? status.themes : [];
  return {
    ...status,
    themes: themeCache,
    runtimeRoot: RUNTIME_ROOT,
    bundledThemeRoots: BUNDLED_THEME_ROOTS,
  };
}

async function applyTheme(themeId, { restart = false } = {}) {
  await ensureBundledThemes();
  const activeTheme = themeId ? await api("use-theme", { ThemeId: themeId }) : null;
  if (!hasInstallMarker()) {
    const installArgs = restart ? ["-RestartExisting"] : [];
    await runPowerShell("manager-install.ps1", installArgs, { timeoutMs: 120000 });
  }
  const args = restart ? ["-RestartExisting"] : [];
  await runPowerShell("start-dream-skin.ps1", args, {
    timeoutMs: 180000,
    completion: "exit",
  });
  // start-dream-skin already performs a verified renderer check.  Do not add a
  // third synchronous status probe here: on this machine each probe starts a
  // new PowerShell process and can make a completed theme switch look frozen.
  return { ok: true, activeTheme };
}

async function setPaused(paused) {
  const result = await api("pause", { Paused: paused ? "true" : "false" });
  return { ok: true, paused: Boolean(result?.paused ?? paused) };
}

async function restoreOfficial({ restart = true } = {}) {
  const status = await api("status");
  if (!status.installed && !status.running) return getStatus();
  const args = ["-RestoreBaseTheme"];
  if (restart) args.push("-ForceRestart");
  await runPowerShell("restore-dream-skin.ps1", args, { timeoutMs: 180000 });
  return getStatus();
}

async function verifySkin() {
  fs.mkdirSync(STATE_ROOT, { recursive: true });
  const screenshotPath = path.join(STATE_ROOT, "manager-verify.png");
  await runPowerShell("verify-dream-skin.ps1", ["-ScreenshotPath", screenshotPath], {
    timeoutMs: 90000,
  });
  return { ok: true, screenshotPath };
}

function sanitizeThemeName(value) {
  const name = String(value || "").trim();
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) {
    throw new Error("主题名称需为 1 到 80 个可见字符。");
  }
  return name;
}

function sanitizeText(value, fallback, maxLength, label) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  if (text.length > maxLength || /[\u0000-\u001f]/.test(text)) {
    throw new Error(`${label}需为 1 到 ${maxLength} 个可见字符。`);
  }
  return text;
}

function sanitizeHexColor(value, fallback) {
  const text = String(value ?? "").trim();
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : fallback;
}

function clampUnit(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(1, Math.max(0, number));
}

function sanitizeThemePayload(payload = {}) {
  const name = sanitizeThemeName(payload.name);
  const appearance = ["auto", "light", "dark"].includes(payload.appearance)
    ? payload.appearance
    : "auto";
  const sourcePalette = payload.palette && typeof payload.palette === "object" ? payload.palette : {};
  const sourceArt = payload.art && typeof payload.art === "object" ? payload.art : {};
  const sourceHome = payload.home && typeof payload.home === "object" ? payload.home : {};
  const palette = {
    accent: sanitizeHexColor(payload.accent ?? sourcePalette.accent, "#7D9344"),
  };
  for (const key of [
    "background",
    "panel",
    "panelAlt",
    "accentAlt",
    "secondary",
    "highlight",
    "text",
    "muted",
    "line",
  ]) {
    const color = sanitizeHexColor(payload[key] ?? sourcePalette[key], null);
    if (color) palette[key] = color;
  }
  const focusX = clampUnit(payload.focusX ?? sourceArt.focusX, 0.72);
  const focusY = clampUnit(payload.focusY ?? sourceArt.focusY, 0.46);
  const safeArea = ["left", "right", "center", "none", "auto"].includes(payload.safeArea ?? sourceArt.safeArea)
    ? payload.safeArea ?? sourceArt.safeArea
    : "auto";
  const taskMode = ["ambient", "banner", "off", "auto"].includes(payload.taskMode ?? sourceArt.taskMode)
    ? payload.taskMode ?? sourceArt.taskMode
    : "auto";
  const intensity = clampUnit(payload.intensity ?? sourceArt.intensity, null);
  const brandSubtitle = sanitizeText(payload.brandSubtitle, "YUEXIN MIAO", 80, "副标题");
  const tagline = sanitizeText(payload.tagline, "今天也要可爱地完成任务。", 120, "欢迎语");
  const statusText = sanitizeText(payload.statusText, "DREAM SKIN ONLINE", 80, "状态文案");
  const quote = sanitizeText(payload.quote, "MAKE SOMETHING WONDERFUL", 120, "短句");
  const homeLayout = ["classic", "poster"].includes(payload.homeLayout ?? sourceHome.layout)
    ? payload.homeLayout ?? sourceHome.layout
    : "classic";
  const cardStyle = ["soft", "glass", "solid"].includes(payload.homeCardStyle ?? sourceHome.cardStyle)
    ? payload.homeCardStyle ?? sourceHome.cardStyle
    : "soft";
  return {
    schemaVersion: 3,
    id: "custom",
    name,
    brandSubtitle,
    tagline,
    projectPrefix: sanitizeText(payload.projectPrefix, "选择项目 · ", 80, "项目提示"),
    projectLabel: sanitizeText(payload.projectLabel, "选择项目", 80, "项目标签"),
    statusText,
    quote,
    appearance,
    palette,
    art: { focusX, focusY, safeArea, taskMode, intensity },
    home: {
      layout: homeLayout,
      title: sanitizeText(payload.homeTitle ?? sourceHome.title, "我们该构建什么？", 80, "海报标题"),
      eyebrow: sanitizeText(payload.homeEyebrow ?? sourceHome.eyebrow, brandSubtitle, 80, "海报眉题"),
      subtitle: sanitizeText(payload.homeSubtitle ?? sourceHome.subtitle, tagline, 120, "海报副标题"),
      badge: sanitizeText(payload.homeBadge ?? sourceHome.badge, statusText, 80, "海报角标"),
      cardStyle,
    },
  };
}

async function createTheme(payload) {
  const imagePath = path.resolve(String(payload.imagePath || ""));
  assertFile(imagePath, "主题图片");
  const sanitizedTheme = sanitizeThemePayload(payload);
  const encoded = Buffer.from(JSON.stringify(sanitizedTheme), "utf8").toString("base64");
  const createdTheme = await api("create-theme", {
    ImagePath: imagePath,
    Name: sanitizedTheme.name,
    ThemeJsonBase64: encoded,
  }, 120000);
  if (createdTheme?.id) {
    themeCache = [createdTheme, ...themeCache.filter((item) => item?.id !== createdTheme.id)];
  }
  // Creation has already completed the safe runtime write. The renderer will
  // refresh its full view in the background instead of blocking on a duplicate
  // status probe here.
  return { theme: createdTheme };
}

function normalizeZipEntry(name) {
  const normalized = String(name || "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/") || /^[a-z]:/i.test(normalized)) return null;
  const parts = normalized.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  return normalized;
}

function inspectThemePackage(packagePath) {
  assertFile(packagePath, "主题包");
  if (fs.statSync(packagePath).size > MAX_PACKAGE_BYTES) throw new Error("主题包不能超过 32 MB。");
  const zip = new AdmZip(packagePath);
  const entries = zip.getEntries().filter((entry) => !entry.isDirectory);
  if (!entries.length || entries.length > 24) throw new Error("主题包为空或文件数量过多。");
  const indexed = new Map();
  for (const entry of entries) {
    const safeName = normalizeZipEntry(entry.entryName);
    if (!safeName) throw new Error("主题包包含不安全路径。");
    indexed.set(safeName, entry);
  }
  const manifestName = [...indexed.keys()].find((name) => name === "theme.json" || name.endsWith("/theme.json"));
  if (!manifestName) throw new Error("主题包中缺少 theme.json。");
  const manifestEntry = indexed.get(manifestName);
  if (manifestEntry.header.size > MAX_THEME_JSON_BYTES) throw new Error("theme.json 过大。");
  let manifest;
  try {
    manifest = JSON.parse(zip.readAsText(manifestEntry));
  } catch {
    throw new Error("theme.json 不是有效 JSON。");
  }
  const imageName = normalizeZipEntry(String(manifest.image || ""));
  if (!imageName || imageName.includes("/")) throw new Error("主题图片必须与 theme.json 位于同一目录。");
  const prefix = manifestName.slice(0, -"theme.json".length);
  const fullImageName = `${prefix}${imageName}`;
  const imageEntry = indexed.get(fullImageName);
  if (!imageEntry) throw new Error("主题包中缺少声明的图片。");
  const extension = path.extname(imageName).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp"].includes(extension)) throw new Error("主题图片格式不受支持。");
  if (imageEntry.header.size < 1 || imageEntry.header.size > MAX_IMAGE_BYTES) {
    throw new Error("主题图片为空或超过 16 MB。");
  }
  return { zip, manifest, imageEntry, extension };
}

async function importTheme(packagePath) {
  const inspected = inspectThemePackage(packagePath);
  fs.mkdirSync(STATE_ROOT, { recursive: true });
  const tempPath = path.join(STATE_ROOT, `.manager-import-${Date.now()}-${process.pid}${inspected.extension}`);
  try {
    fs.writeFileSync(tempPath, inspected.imageEntry.getData(), { flag: "wx" });
    return await createTheme({ ...inspected.manifest, imagePath: tempPath });
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
}

async function exportTheme(themeId, outputPath) {
  const themes = await listThemes();
  const theme = themes.find((item) => item.id === themeId);
  if (!theme) throw new Error("主题不存在。");
  const manifestPath = path.join(theme.directory, "theme.json");
  assertFile(manifestPath, "主题配置");
  assertFile(theme.imagePath, "主题图片");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const imageName = `art${path.extname(theme.imagePath).toLowerCase()}`;
  manifest.image = imageName;
  const zip = new AdmZip();
  zip.addFile("theme.json", Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"));
  zip.addLocalFile(theme.imagePath, "", imageName);
  const finalPath = outputPath.toLowerCase().endsWith(".ymskin") ? outputPath : `${outputPath}.ymskin`;
  zip.writeZip(finalPath);
  return { ok: true, path: finalPath, name: theme.name };
}

async function deleteTheme(themeId) {
  const result = await api("delete-theme", { ThemeId: themeId });
  const deletedThemeId = String(result?.deleted || themeId);
  themeCache = themeCache.filter((item) => item?.id !== deletedThemeId);
  // The runtime holds its operation lock while it validates the target and
  // deletes it. Return once that write is complete; a later UI refresh will
  // collect the full status without holding the interaction overlay open.
  return { ok: true, deletedThemeId };
}

async function renameTheme(themeId, name) {
  return { theme: await api("rename-theme", { ThemeId: themeId, Name: sanitizeThemeName(name) }) };
}

async function resolveThemePreview(themeId) {
  const themes = themeCache.length ? themeCache : await listThemes();
  const theme = themes.find((item) => item.id === themeId);
  if (!theme) throw new Error("主题不存在。");
  const directory = fs.realpathSync(theme.directory);
  const image = fs.realpathSync(theme.imagePath);
  const prefix = `${directory}${path.sep}`.toLowerCase();
  if (!image.toLowerCase().startsWith(prefix)) throw new Error("主题图片路径无效。");
  return image;
}

function getPaths() {
  return {
    state: STATE_ROOT,
    themes: path.join(STATE_ROOT, "themes"),
    images: path.join(STATE_ROOT, "images"),
    logs: STATE_ROOT,
    runtime: RUNTIME_ROOT,
  };
}

module.exports = {
  getStatus: () => enqueue(getStatus),
  listThemes: () => enqueue(listThemes),
  applyTheme: (themeId, options) => enqueue(() => applyTheme(themeId, options)),
  setPaused: (paused) => enqueue(() => setPaused(paused)),
  restoreOfficial: (options) => enqueue(() => restoreOfficial(options)),
  verifySkin: () => enqueue(verifySkin),
  createTheme: (payload) => enqueue(() => createTheme(payload)),
  importTheme: (packagePath) => enqueue(() => importTheme(packagePath)),
  exportTheme: (themeId, outputPath) => enqueue(() => exportTheme(themeId, outputPath)),
  renameTheme: (themeId, name) => enqueue(() => renameTheme(themeId, name)),
  deleteTheme: (themeId) => enqueue(() => deleteTheme(themeId)),
  resolveThemePreview: (themeId) => enqueue(() => resolveThemePreview(themeId)),
  getPaths,
  __test: {
    normalizeZipEntry,
    sanitizeThemeName,
    sanitizeThemePayload,
    inspectThemePackage,
    toRealResourcePath,
    hasInstallMarker,
  },
};

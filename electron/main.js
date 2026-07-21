const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  protocol,
  dialog,
  shell,
  nativeImage,
  Notification,
} = require("electron");
const manager = require("../engine/manager");
const { createSkinGuardian } = require("./skin-guardian");
const { analyzeNativeImagePalette } = require("./image-palette");
const {
  LOGIN_ITEM_ARGS,
  STARTUP_SHORTCUT_NAME,
  LEGACY_STARTUP_SHORTCUT_NAME,
  resolveLoginItemPath,
  isStartupShortcutForApp,
  isLegacyDreamSkinStartupShortcut,
  isLegacyDreamSkinRegistryLoginItem,
} = require("./login-item");

const LEGACY_LOGIN_ITEM_NAME = "cn.yuexinmiao.codexskinmanager";
const LEGACY_LOGIN_ITEM_REGISTRY_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "yuexin-theme",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
let tray = null;
let quitting = false;
let trayNoticeShown = false;
let skinGuardian = null;
let trayRefreshTimer = null;
let pendingTrayStatus = null;

function qaScreenshotPath() {
  const prefix = "--qa-screenshot=";
  const argument = process.argv.find((item) => item.startsWith(prefix));
  return argument ? path.resolve(argument.slice(prefix.length)) : null;
}

function qaReportPath() {
  const prefix = "--qa-report=";
  const argument = process.argv.find((item) => item.startsWith(prefix));
  return argument ? path.resolve(argument.slice(prefix.length)) : null;
}

function qaView() {
  const prefix = "--qa-view=";
  const value = process.argv.find((item) => item.startsWith(prefix))?.slice(prefix.length);
  return ["home", "themes", "create", "settings"].includes(value) ? value : "home";
}

function qaScrollPosition() {
  const prefix = "--qa-scroll=";
  const value = process.argv.find((item) => item.startsWith(prefix))?.slice(prefix.length);
  return ["top", "bottom"].includes(value) ? value : "top";
}

function qaWaitMs() {
  const prefix = "--qa-wait-ms=";
  const value = Number.parseInt(process.argv.find((item) => item.startsWith(prefix))?.slice(prefix.length) || "0", 10);
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 15000) : 0;
}

function appIconPath() {
  return path.join(__dirname, "..", "assets", "monthly-cat-icon.png");
}

function showWindow() {
  if (!mainWindow) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: "月薪喵 Codex 皮肤管家",
    icon: appIconPath(),
    backgroundColor: "#f3f5f1",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "..", "src", "index.html"));
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.once("ready-to-show", () => {
    if (!process.argv.includes("--tray")) mainWindow.show();
  });
  mainWindow.webContents.once("did-finish-load", async () => {
    const screenshotPath = qaScreenshotPath();
    if (!screenshotPath) return;
    try {
      await mainWindow.webContents.executeJavaScript(`new Promise((resolve) => {
        const deadline = Date.now() + 25000;
        const timer = setInterval(() => {
          const overlay = document.getElementById('busyOverlay');
          if (!overlay || overlay.hidden || Date.now() >= deadline) {
            clearInterval(timer);
            resolve();
          }
        }, 150);
      })`);
      await mainWindow.webContents.executeJavaScript(`new Promise((resolve) => {
        const complete = () => [...document.images].every((img) => img.complete && img.naturalWidth > 0);
        const deadline = Date.now() + 5000;
        const check = () => {
          if (complete() || Date.now() >= deadline) {
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 300)));
            return;
          }
          setTimeout(check, 80);
        };
        check();
      })`);
      const view = qaView();
      if (view !== "home") {
        await mainWindow.webContents.executeJavaScript(`document.querySelector('[data-view="${view}"]')?.click()`);
        await mainWindow.webContents.executeJavaScript(`new Promise((resolve) => setTimeout(resolve, 500))`);
      }
      if (qaScrollPosition() === "bottom") {
        await mainWindow.webContents.executeJavaScript(`(() => {
          const page = [...document.querySelectorAll('.page')].find((node) => node.classList.contains('active'));
          if (page) page.scrollTop = page.scrollHeight;
        })()`);
        await mainWindow.webContents.executeJavaScript(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      }
      if (qaWaitMs() > 0) {
        await mainWindow.webContents.executeJavaScript(`new Promise((resolve) => setTimeout(resolve, ${qaWaitMs()}))`);
      }
      const qaLoginItem = {
        target: loginItemPath(),
        portableWrapper: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
      };
      const metrics = await mainWindow.webContents.executeJavaScript(`(() => {
        const visible = [...document.querySelectorAll('.page')].find((node) => node.classList.contains('active'));
        const controls = [...document.querySelectorAll('button')].filter((button) => {
          const style = getComputedStyle(button);
          const rect = button.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
        });
        return {
          viewport: { width: innerWidth, height: innerHeight },
          body: { scrollWidth: document.body.scrollWidth, scrollHeight: document.body.scrollHeight },
          loginItem: ${JSON.stringify(qaLoginItem)},
          activePage: visible?.dataset.page || null,
          page: visible ? {
            clientHeight: visible.clientHeight,
            scrollHeight: visible.scrollHeight,
            scrollTop: visible.scrollTop,
            overflowY: getComputedStyle(visible).overflowY,
            scrollable: visible.scrollHeight > visible.clientHeight + 1,
            atBottom: visible.scrollHeight - visible.clientHeight - visible.scrollTop <= 2,
          } : null,
          missingImages: [...document.images].filter((img) => img.getAttribute('src') && (!img.complete || img.naturalWidth === 0)).map((img) => img.src),
          clippedButtons: controls.filter((button) => {
            const rect = button.getBoundingClientRect();
            const compactControl = button.classList.contains('icon-button');
            const page = button.closest('.page');
            const pageScrolls = page && page.scrollHeight > page.clientHeight + 1;
            return (compactControl && (rect.width < 32 || rect.height < 32)) || rect.right > innerWidth || (!pageScrolls && rect.bottom > innerHeight);
          }).map((button) => button.id || button.title || button.textContent.trim()),
          text: document.body.innerText.slice(0, 1200)
        };
      })()`);
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      const image = await mainWindow.webContents.capturePage();
      fs.writeFileSync(screenshotPath, image.toPNG());
      const qaResult = { screenshotPath, metrics };
      const reportPath = qaReportPath();
      if (reportPath) {
        fs.mkdirSync(path.dirname(reportPath), { recursive: true });
        fs.writeFileSync(reportPath, JSON.stringify(qaResult, null, 2), "utf8");
      }
      console.log(`__YMSM_QA__${JSON.stringify(qaResult)}`);
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      quitting = true;
      skinGuardian?.stop();
      // The capture has already been written. Do not leave an isolated QA
      // process alive because its tray or diagnostics still own the event loop.
      app.exit(process.exitCode || 0);
    }
  });
  mainWindow.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    mainWindow.hide();
    if (!trayNoticeShown && Notification.isSupported()) {
      trayNoticeShown = true;
      new Notification({
        title: "月薪喵皮肤管家",
        body: "已收进系统托盘，主题守护仍在运行。",
        icon: appIconPath(),
      }).show();
    }
  });
}

function notify(title, body) {
  if (!Notification.isSupported()) return;
  new Notification({ title, body, icon: appIconPath() }).show();
}

function loginItemPath() {
  return resolveLoginItemPath({
    portableExecutableFile: process.env.PORTABLE_EXECUTABLE_FILE,
    executablePath: app.getPath("exe"),
  });
}

function startupShortcutPath() {
  return path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", STARTUP_SHORTCUT_NAME);
}

function legacyStartupShortcutPath() {
  return path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", LEGACY_STARTUP_SHORTCUT_NAME);
}

function getAutoStartState() {
  const shortcutPath = startupShortcutPath();
  if (!fs.existsSync(shortcutPath)) return false;
  try {
    return isStartupShortcutForApp(shell.readShortcutLink(shortcutPath), loginItemPath());
  } catch (error) {
    console.warn("Unable to read the Windows startup shortcut:", error);
    return false;
  }
}

function removeLegacyLoginItem() {
  try {
    const query = execFileSync("reg.exe", ["query", LEGACY_LOGIN_ITEM_REGISTRY_KEY, "/v", LEGACY_LOGIN_ITEM_NAME], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    if (!isLegacyDreamSkinRegistryLoginItem(query)) return false;
    execFileSync("reg.exe", ["delete", LEGACY_LOGIN_ITEM_REGISTRY_KEY, "/v", LEGACY_LOGIN_ITEM_NAME, "/f"], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return true;
  } catch (error) {
    // A missing legacy value is the normal case on fresh installs.
    if (error?.status !== 1) console.warn("Unable to remove the legacy registry login item:", error);
    return false;
  }
}

function removeLegacyStartupShortcut() {
  const shortcutPath = legacyStartupShortcutPath();
  if (!fs.existsSync(shortcutPath)) return false;
  try {
    if (isLegacyDreamSkinStartupShortcut(shell.readShortcutLink(shortcutPath))) {
      fs.rmSync(shortcutPath, { force: true });
      return true;
    }
  } catch (error) {
    console.warn("Unable to remove the legacy startup shortcut:", error);
  }
  return false;
}

function setAutoStart(enabled) {
  const shortcutPath = startupShortcutPath();
  if (enabled) {
    fs.mkdirSync(path.dirname(shortcutPath), { recursive: true });
    const written = shell.writeShortcutLink(shortcutPath, fs.existsSync(shortcutPath) ? "replace" : "create", {
      target: loginItemPath(),
      cwd: path.dirname(loginItemPath()),
      args: LOGIN_ITEM_ARGS.join(" "),
      description: "登录 Windows 后启动月薪喵 Codex 皮肤管家，并恢复当前皮肤",
    });
    if (!written || !getAutoStartState()) {
      throw new Error("未能写入 Windows 启动快捷方式，请检查启动文件夹权限。");
    }
  } else {
    fs.rmSync(shortcutPath, { force: true });
  }
  removeLegacyLoginItem();
  removeLegacyStartupShortcut();
  return { autoStart: getAutoStartState(), startupShortcutPath: shortcutPath, loginItemPath: loginItemPath() };
}

function migrateLegacyAutoStart() {
  // These are independent legacy entry points. Do not short-circuit here: a
  // machine can retain both the old Run value and the old Startup shortcut.
  const removedLegacyLoginItem = removeLegacyLoginItem();
  const removedLegacyStartupShortcut = removeLegacyStartupShortcut();
  const hadLegacyAutoStart = removedLegacyLoginItem || removedLegacyStartupShortcut;
  if (!hadLegacyAutoStart || !app.isPackaged || getAutoStartState()) return;
  try {
    setAutoStart(true);
  } catch (error) {
    console.warn("Unable to migrate the legacy Windows startup setting:", error);
  }
}

function startSkinGuardian() {
  if (skinGuardian) return;
  skinGuardian = createSkinGuardian({
    getStatus: () => manager.getStatus(),
    reapply: (themeId, options) => manager.applyTheme(themeId, options),
    onRecovered: ({ activeTheme, launchedAtLogin }) => {
      scheduleTrayRefresh({ activeTheme, paused: false, running: true });
      if (launchedAtLogin) {
        notify("月薪喵皮肤管家", `已启动 Codex 并自动恢复“${activeTheme.name || "当前主题"}”。`);
      }
    },
    onManualCodexDetected: () => {
      notify("Codex 已按普通方式启动", "为避免打断当前会话，皮肤管家不会自动重启它。下次请从“启动并应用”或开机自启动进入带皮肤的 Codex。");
    },
    onError: (error) => {
      console.warn("Skin guardian will retry after a background check failed:", error);
    },
  });
  skinGuardian.start({ launchAtLogin: process.argv.includes("--tray") });
}

function scheduleTrayRefresh(status = null) {
  if (!tray) return;
  // A successful apply already has enough verified information for the tray.
  // Coalesce delayed updates so they do not race the renderer's background
  // refresh with another expensive full status probe.
  if (status) pendingTrayStatus = status;
  if (trayRefreshTimer) return;
  trayRefreshTimer = setTimeout(() => {
    trayRefreshTimer = null;
    const statusSnapshot = pendingTrayStatus;
    pendingTrayStatus = null;
    void rebuildTrayMenu(statusSnapshot).catch((error) => {
      console.warn("Unable to refresh the tray state:", error);
    });
  }, 0);
}

async function confirmApplyIfNeeded() {
  const status = await manager.getStatus();
  const needsRestart = status.codexRunning && (!status.sessionVerified || !status.installed);
  if (!needsRestart) return true;
  const result = await dialog.showMessageBox(mainWindow, {
    type: "question",
    title: "需要重启 Codex",
    message: "首次启用或重新连接皮肤需要重启一次 Codex。",
    detail: "尚未发送的输入可能丢失。重启后会自动应用当前主题。",
    buttons: ["重启并继续", "取消"],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return result.response === 0;
}

async function applyFromUi(themeId) {
  if (!(await confirmApplyIfNeeded())) return { canceled: true };
  const result = await manager.applyTheme(themeId, { restart: true });
  scheduleTrayRefresh({ activeTheme: result.activeTheme, paused: false, running: true });
  return result;
}

async function restoreFromUi() {
  const status = await manager.getStatus();
  if (status.codexRunning) {
    const result = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "恢复官方外观",
      message: "Codex 将关闭并以官方外观重新打开。",
      detail: "当前皮肤会停止，调试会话会关闭，可逆配置备份会被归档。",
      buttons: ["恢复并重启", "取消"],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (result.response !== 0) return { canceled: true };
  }
  const restored = await manager.restoreOfficial({ restart: true });
  scheduleTrayRefresh();
  return restored;
}

async function trayAction(action, successMessage) {
  try {
    await action();
    if (successMessage) notify("月薪喵皮肤管家", successMessage);
  } catch (error) {
    notify("操作失败", error.message || String(error));
  } finally {
    scheduleTrayRefresh();
  }
}

async function rebuildTrayMenu(statusSnapshot = null) {
  if (!tray) return;
  let status = statusSnapshot;
  if (!status) {
    try {
      status = await manager.getStatus();
    } catch {}
  }
  const themeName = status?.activeTheme?.name || "月薪喵";
  const stateLabel = status?.paused
    ? "已暂停"
    : status?.running
      ? "运行中"
      : "未连接";
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `${stateLabel} · ${themeName}`, enabled: false },
      { type: "separator" },
      { label: "打开管理器", click: showWindow },
      {
        label: "应用当前主题",
        click: () => trayAction(() => applyFromUi(status?.activeTheme?.id), "主题已应用。"),
      },
      {
        label: status?.paused ? "继续显示皮肤" : "暂停皮肤",
        click: () => trayAction(() => manager.setPaused(!status?.paused), status?.paused ? "皮肤已继续。" : "皮肤已暂停。"),
      },
      { type: "separator" },
      { label: "恢复官方外观", click: () => trayAction(restoreFromUi, "已恢复官方外观。") },
      { type: "separator" },
      {
        label: "退出管理器",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function createTray() {
  const icon = nativeImage.createFromPath(appIconPath()).resize({ width: 20, height: 20 });
  tray = new Tray(icon);
  tray.setToolTip("月薪喵 Codex 皮肤管家");
  tray.on("double-click", showWindow);
  scheduleTrayRefresh();
}

function registerThemeProtocol() {
  protocol.handle("yuexin-theme", async (request) => {
    try {
      const url = new URL(request.url);
      const themeId = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      const filePath = await manager.resolveThemePreview(themeId);
      const extension = path.extname(filePath).toLowerCase();
      const mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
      }[extension] || "application/octet-stream";
      return new Response(fs.readFileSync(filePath), {
        status: 200,
        headers: { "content-type": mime, "cache-control": "no-store" },
      });
    } catch (error) {
      if (qaScreenshotPath()) console.error(`__YMSM_THEME_PROTOCOL__${error.stack || error.message || error}`);
      return new Response(error.message || "Preview unavailable", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
  });
}

function handle(channel, callback) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await callback(event, ...args);
    } catch (error) {
      throw new Error(error.message || String(error));
    }
  });
}

function registerIpc() {
  handle("manager:status", async () => ({
    ...(await manager.getStatus()),
    autoStart: getAutoStartState(),
    appVersion: app.getVersion(),
    packaged: app.isPackaged,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  }));
  handle("manager:apply", (_event, themeId) => applyFromUi(themeId));
  handle("manager:pause", (_event, paused) => manager.setPaused(Boolean(paused)));
  handle("manager:restore", () => restoreFromUi());
  handle("manager:verify", async () => {
    const result = await manager.verifySkin();
    shell.showItemInFolder(result.screenshotPath);
    return result;
  });
  handle("manager:choose-image", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择主题背景图",
      properties: ["openFile"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    return result.canceled || !result.filePaths.length
      ? { canceled: true }
      : { path: result.filePaths[0], name: path.basename(result.filePaths[0]) };
  });
  handle("manager:analyze-image-palette", (_event, filePath) => {
    const rawPath = String(filePath || "").trim();
    if (!rawPath) throw new Error("请先选择背景图。");
    const imagePath = path.resolve(rawPath);
    const extension = path.extname(imagePath).toLowerCase();
    if (!new Set([".png", ".jpg", ".jpeg", ".webp"]).has(extension)) {
      throw new Error("仅支持 PNG、JPG、JPEG 或 WebP 图片。");
    }
    let stat;
    try {
      stat = fs.statSync(imagePath);
    } catch {
      throw new Error("图片不存在或无法读取。");
    }
    if (!stat.isFile()) throw new Error("请选择有效的图片文件。");
    const image = nativeImage.createFromPath(imagePath);
    if (image.isEmpty()) throw new Error("无法读取该图片的像素数据。");
    return analyzeNativeImagePalette(image);
  });
  handle("manager:create-theme", (_event, payload) => manager.createTheme(payload || {}));
  handle("manager:rename-theme", (_event, themeId, name) => manager.renameTheme(themeId, name));
  handle("manager:import-theme", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "导入月薪喵主题包",
      properties: ["openFile"],
      filters: [
        { name: "月薪喵主题包", extensions: ["ymskin", "zip"] },
        { name: "全部文件", extensions: ["*"] },
      ],
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true };
    return manager.importTheme(result.filePaths[0]);
  });
  handle("manager:export-theme", async (_event, themeId, themeName) => {
    const safeName = String(themeName || "theme").replace(/[<>:\"/\\|?*]+/g, "-");
    const result = await dialog.showSaveDialog(mainWindow, {
      title: "导出主题",
      defaultPath: `${safeName}.ymskin`,
      filters: [{ name: "月薪喵主题包", extensions: ["ymskin"] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const exported = await manager.exportTheme(themeId, result.filePath);
    shell.showItemInFolder(exported.path);
    return exported;
  });
  handle("manager:delete-theme", async (_event, themeId, themeName) => {
    const result = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "删除主题",
      message: `确定删除“${themeName || "此主题"}”吗？`,
      buttons: ["删除", "取消"],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (result.response !== 0) return { canceled: true };
    return manager.deleteTheme(themeId);
  });
  handle("manager:open-folder", async (_event, kind) => {
    const target = manager.getPaths()[kind];
    if (!target) throw new Error("目录类型无效。");
    fs.mkdirSync(target, { recursive: true });
    const message = await shell.openPath(target);
    if (message) throw new Error(message);
    return { ok: true };
  });
  handle("manager:set-auto-start", async (_event, enabled) => {
    return setAutoStart(Boolean(enabled));
  });
  handle("manager:open-source", async () => {
    await shell.openExternal("https://github.com/SouthautumnYa/codex-skin-manager");
    return { ok: true };
  });
}

app.on("second-instance", () => showWindow());
app.on("before-quit", () => {
  quitting = true;
  skinGuardian?.stop();
});

app.whenReady().then(async () => {
  app.setAppUserModelId("cn.yuexinmiao.codexskinmanager");
  migrateLegacyAutoStart();
  registerThemeProtocol();
  registerIpc();
  createWindow();
  createTray();
  startSkinGuardian();
});

app.on("activate", showWindow);
app.on("window-all-closed", () => {});

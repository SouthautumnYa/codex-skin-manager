const fs = require("fs");
const path = require("path");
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

function qaScreenshotPath() {
  const prefix = "--qa-screenshot=";
  const argument = process.argv.find((item) => item.startsWith(prefix));
  return argument ? path.resolve(argument.slice(prefix.length)) : null;
}

function qaView() {
  const prefix = "--qa-view=";
  const value = process.argv.find((item) => item.startsWith(prefix))?.slice(prefix.length);
  return ["home", "themes", "create", "settings"].includes(value) ? value : "home";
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
          activePage: visible?.dataset.page || null,
          missingImages: [...document.images].filter((img) => img.getAttribute('src') && (!img.complete || img.naturalWidth === 0)).map((img) => img.src),
          clippedButtons: controls.filter((button) => {
            const rect = button.getBoundingClientRect();
            const compactControl = button.classList.contains('icon-button');
            return (compactControl && (rect.width < 32 || rect.height < 32)) || rect.right > innerWidth || rect.bottom > innerHeight;
          }).map((button) => button.id || button.title || button.textContent.trim()),
          text: document.body.innerText.slice(0, 1200)
        };
      })()`);
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      const image = await mainWindow.webContents.capturePage();
      fs.writeFileSync(screenshotPath, image.toPNG());
      console.log(`__YMSM_QA__${JSON.stringify({ screenshotPath, metrics })}`);
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      quitting = true;
      app.quit();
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
  // The renderer must be released as soon as the verified theme launch
  // completes.  Refreshing the tray has no bearing on that result and can take
  // several seconds because it performs another local status probe.
  void rebuildTrayMenu().catch((error) => {
    console.warn("Unable to refresh the tray state after applying a theme:", error);
  });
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
  await rebuildTrayMenu();
  return restored;
}

async function trayAction(action, successMessage) {
  try {
    await action();
    if (successMessage) notify("月薪喵皮肤管家", successMessage);
  } catch (error) {
    notify("操作失败", error.message || String(error));
  } finally {
    await rebuildTrayMenu();
  }
}

async function rebuildTrayMenu() {
  if (!tray) return;
  let status = null;
  try {
    status = await manager.getStatus();
  } catch {}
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
  rebuildTrayMenu();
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
    autoStart: app.getLoginItemSettings().openAtLogin,
    appVersion: app.getVersion(),
    packaged: app.isPackaged,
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
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: app.getPath("exe"),
      args: ["--tray"],
    });
    return { autoStart: app.getLoginItemSettings().openAtLogin };
  });
  handle("manager:open-source", async () => {
    await shell.openExternal("https://github.com/ZhjGo/codex-skin-manager");
    return { ok: true };
  });
}

app.on("second-instance", () => showWindow());
app.on("before-quit", () => {
  quitting = true;
});

app.whenReady().then(async () => {
  app.setAppUserModelId("cn.yuexinmiao.codexskinmanager");
  registerThemeProtocol();
  registerIpc();
  createWindow();
  createTray();
});

app.on("activate", showWindow);
app.on("window-all-closed", () => {});

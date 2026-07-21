const fs = require("fs");
const path = require("path");

const LOGIN_ITEM_ARGS = Object.freeze(["--tray"]);
const STARTUP_SHORTCUT_NAME = "月薪喵 Codex 皮肤管家.lnk";
const LEGACY_STARTUP_SHORTCUT_NAME = "月薪喵 皮肤控制.lnk";

/**
 * electron-builder's portable wrapper exposes the original executable through
 * PORTABLE_EXECUTABLE_FILE. Electron itself runs from a temporary extraction
 * directory, which must never be saved as a Windows login-item target.
 */
function resolveLoginItemPath({ portableExecutableFile, executablePath, exists = fs.existsSync } = {}) {
  const portablePath = typeof portableExecutableFile === "string" ? portableExecutableFile.trim() : "";
  if (portablePath && path.isAbsolute(portablePath) && exists(portablePath)) return portablePath;
  return executablePath;
}

function isSameWindowsPath(left, right) {
  return path.normalize(String(left || "")).toLowerCase() === path.normalize(String(right || "")).toLowerCase();
}

function isStartupShortcutForApp(details, executablePath) {
  if (!details || !isSameWindowsPath(details.target, executablePath)) return false;
  const args = String(details.args || "").trim();
  return args === LOGIN_ITEM_ARGS.join(" ");
}

function isLegacyDreamSkinStartupShortcut(details) {
  const targetName = path.basename(String(details?.target || "")).toLowerCase();
  const args = String(details?.args || "").replace(/\\/g, "/").toLowerCase();
  return ["pwsh.exe", "powershell.exe"].includes(targetName)
    && args.includes("codex-dream-skin/scripts/tray-dream-skin.ps1");
}

function isLegacyDreamSkinRegistryLoginItem(value) {
  const command = String(value || "").replace(/\\/g, "/").toLowerCase();
  return command.includes("codex-skin-manager") && /(?:^|\s)--tray(?:\s|$)/.test(command);
}

module.exports = {
  LOGIN_ITEM_ARGS,
  STARTUP_SHORTCUT_NAME,
  LEGACY_STARTUP_SHORTCUT_NAME,
  resolveLoginItemPath,
  isSameWindowsPath,
  isStartupShortcutForApp,
  isLegacyDreamSkinStartupShortcut,
  isLegacyDreamSkinRegistryLoginItem,
};

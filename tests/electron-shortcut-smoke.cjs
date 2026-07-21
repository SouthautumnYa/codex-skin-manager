const fs = require("fs");
const os = require("os");
const path = require("path");
const { app, shell } = require("electron");

app.whenReady().then(() => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ymsm-shortcut-smoke-"));
  const targetDir = path.join(root, "Folder With Spaces");
  const target = path.join(targetDir, "月薪喵 Codex 皮肤管家.exe");
  const shortcut = path.join(root, "月薪喵 Codex 皮肤管家.lnk");
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(process.env.ComSpec, target);
    const written = shell.writeShortcutLink(shortcut, "create", {
      target,
      cwd: targetDir,
      args: "--tray",
      description: "shortcut smoke test",
    });
    const details = shell.readShortcutLink(shortcut);
    const result = {
      written,
      exists: fs.existsSync(shortcut),
      targetMatches: path.normalize(details.target).toLowerCase() === path.normalize(target).toLowerCase(),
      args: details.args,
    };
    console.log(`__YMSM_SHORTCUT_SMOKE__${JSON.stringify(result)}`);
    process.exitCode = result.written && result.exists && result.targetMatches && result.args === "--tray" ? 0 : 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    app.quit();
  }
});

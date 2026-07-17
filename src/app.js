const api = window.yuexinAPI;

const viewMeta = {
  home: ["总览", "Codex 与主题运行状态"],
  themes: ["主题库", "切换、导入与导出"],
  create: ["制作主题", "组合背景图与外观参数"],
  settings: ["设置", "托盘、目录与版本信息"],
};

let currentStatus = null;
let selectedImagePath = "";
let toastTimer = null;
let renameTarget = null;

function icons() {
  if (window.lucide) window.lucide.createIcons({ attrs: { "aria-hidden": "true" } });
}

function friendlyError(error) {
  return String(error?.message || error || "操作失败")
    .replace(/^Error invoking remote method '[^']+': Error:\s*/, "")
    .replace(/^Error:\s*/, "")
    .trim();
}

function setBusy(busy, text = "处理中") {
  const overlay = document.getElementById("busyOverlay");
  overlay.hidden = !busy;
  document.getElementById("busyText").textContent = text;
}

function showToast(message, type = "ok") {
  const toast = document.getElementById("toast");
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast ${type}`;
  toast.hidden = false;
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3600);
}

function switchView(view) {
  if (!viewMeta[view]) return;
  document.querySelectorAll("[data-page]").forEach((page) => {
    page.classList.toggle("active", page.dataset.page === view);
  });
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  document.getElementById("pageTitle").textContent = viewMeta[view][0];
  document.getElementById("pageSubtitle").textContent = viewMeta[view][1];
}

function previewUrl(themeId) {
  return themeId ? `yuexin-theme://local/${encodeURIComponent(themeId)}?v=${Date.now()}` : "";
}

function statusText(status) {
  if (status.paused) return "已暂停";
  if (status.running) return "运行中";
  if (status.codexRunning) return "等待连接";
  return "未启动";
}

function renderHome(status) {
  const active = status.activeTheme || status.themes.find((theme) => theme.active) || status.themes[0];
  document.getElementById("codexStatus").textContent = status.codexInstalled
    ? status.codexRunning ? "正在运行" : "已安装"
    : "未检测到";
  document.getElementById("codexVersion").textContent = status.codexVersion
    ? `版本 ${status.codexVersion}`
    : "Microsoft Store";
  document.getElementById("skinStatus").textContent = statusText(status);
  document.getElementById("skinPort").textContent = `端口 ${status.port || 9335}`;
  document.getElementById("activeThemeName").textContent = active?.name || "月薪喵";
  const appearanceMap = { auto: "自动外观", light: "浅色外观", dark: "深色外观" };
  document.getElementById("activeAppearance").textContent = appearanceMap[active?.appearance] || "自动外观";

  const preview = document.getElementById("activePreview");
  preview.src = previewUrl(active?.id);
  preview.alt = `${active?.name || "当前主题"}预览`;
  document.getElementById("previewEyebrow").textContent = active?.subtitle || "YUEXIN MIAO";
  document.getElementById("previewTitle").textContent = active?.name || "月薪喵";
  document.getElementById("previewTagline").textContent = active?.tagline || "今天也要可爱地完成任务。";

  document.getElementById("checkCodex").textContent = status.codexInstalled ? "已识别" : "未找到";
  document.getElementById("checkInstall").textContent = status.installed ? "已初始化" : "首次应用时建立";
  document.getElementById("checkNode").textContent = status.nodeVersion ? `v${status.nodeVersion}`.replace(/^vv/, "v") : "未找到";
  document.getElementById("checkSession").textContent = status.sessionVerified ? "已验证" : "未连接";

  const pauseButton = document.getElementById("btnPause");
  pauseButton.disabled = !status.running && !status.paused;
  pauseButton.innerHTML = status.paused
    ? '<i data-lucide="play"></i><span>继续皮肤</span>'
    : '<i data-lucide="pause"></i><span>暂停皮肤</span>';
  document.getElementById("btnVerify").disabled = !status.running || status.paused;
  document.getElementById("btnRestore").disabled = !status.installed && !status.running;

  const dot = document.getElementById("sidebarDot");
  dot.className = `status-dot ${status.paused ? "paused" : status.running ? "ok" : ""}`;
  document.getElementById("sidebarState").textContent = statusText(status);
  document.getElementById("sidebarTheme").textContent = active?.name || "月薪喵";
  const badge = document.getElementById("connectionBadge");
  badge.textContent = statusText(status);
  badge.className = `connection-badge ${status.paused ? "paused" : status.running ? "ok" : ""}`;
  icons();
}

function createIconButton(iconName, title, handler, className = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `icon-button ${className}`.trim();
  button.title = title;
  button.setAttribute("aria-label", title);
  const icon = document.createElement("i");
  icon.dataset.lucide = iconName;
  button.append(icon);
  button.addEventListener("click", handler);
  return button;
}

function renderThemes(status) {
  const themes = Array.isArray(status.themes) ? status.themes : [];
  document.getElementById("themeCount").textContent = `${themes.length} 个主题`;
  const grid = document.getElementById("themeGrid");
  grid.replaceChildren();

  for (const theme of themes) {
    const card = document.createElement("article");
    card.className = `theme-card${theme.active ? " active" : ""}`;

    const preview = document.createElement("div");
    preview.className = "theme-preview";
    const image = document.createElement("img");
    image.src = previewUrl(theme.id);
    image.alt = `${theme.name}预览`;
    preview.append(image);
    if (theme.active) {
      const badge = document.createElement("span");
      badge.className = "theme-state";
      badge.textContent = "使用中";
      preview.append(badge);
    }

    const meta = document.createElement("div");
    meta.className = "theme-meta";
    const nameLine = document.createElement("div");
    nameLine.className = "theme-name-line";
    const title = document.createElement("h2");
    title.textContent = theme.name;
    const mode = document.createElement("span");
    mode.textContent = theme.protected ? "内置" : theme.appearance || "自动";
    nameLine.append(title, mode);
    const tagline = document.createElement("p");
    tagline.textContent = theme.tagline || "Codex Dream Skin 主题";
    const actions = document.createElement("div");
    actions.className = "theme-actions";

    const applyButton = document.createElement("button");
    applyButton.type = "button";
    applyButton.className = `button${theme.active ? "" : " primary"}`;
    applyButton.innerHTML = `<i data-lucide="${theme.active ? "refresh-cw" : "play"}"></i><span>${theme.active ? "重新应用" : "应用"}</span>`;
    applyButton.addEventListener("click", () => applyTheme(theme.id, theme.name));
    actions.append(applyButton);
    actions.append(createIconButton("pencil", `重命名 ${theme.name}`, () => openRenameDialog(theme)));
    actions.append(createIconButton("download", `导出 ${theme.name}`, () => exportTheme(theme)));
    if (!theme.protected) {
      actions.append(createIconButton("trash-2", `删除 ${theme.name}`, () => deleteTheme(theme), "danger"));
    }

    meta.append(nameLine, tagline, actions);
    card.append(preview, meta);
    grid.append(card);
  }
  icons();
}

function renderSettings(status) {
  document.getElementById("autoStartToggle").checked = Boolean(status.autoStart);
  document.getElementById("stateRootText").textContent = status.stateRoot || "CodexDreamSkin";
  document.getElementById("runtimeText").textContent = status.runtimeRoot || "Dream Skin";
  document.getElementById("versionText").textContent = `版本 ${status.appVersion || "1.0.0"}`;
  document.getElementById("buildText").textContent = status.packaged ? "Windows x64 安装版" : "Windows x64 开发版";
}

async function refresh({ quiet = false } = {}) {
  if (!quiet) setBusy(true, "正在读取本机状态");
  try {
    currentStatus = await api.status();
    renderHome(currentStatus);
    renderThemes(currentStatus);
    renderSettings(currentStatus);
    return currentStatus;
  } catch (error) {
    showToast(friendlyError(error), "error");
    throw error;
  } finally {
    if (!quiet) setBusy(false);
  }
}

function refreshInBackground() {
  void refresh({ quiet: true }).catch((error) => {
    console.warn("Background status refresh failed:", error);
    showToast(`状态刷新失败：${friendlyError(error)}`, "error");
  });
}

async function applyTheme(themeId, themeName) {
  setBusy(true, `正在应用“${themeName || "当前主题"}”`);
  let applied = false;
  try {
    const result = await api.apply(themeId);
    if (result?.canceled) return;
    applied = true;
    showToast(`已应用“${themeName || result.activeTheme?.name || "当前主题"}”`);
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
  if (applied) refreshInBackground();
}

function updateThemeNameLocally(themeId, name) {
  if (!currentStatus) return;
  const update = (theme) => (theme?.id === themeId ? { ...theme, name } : theme);
  currentStatus = {
    ...currentStatus,
    activeTheme: update(currentStatus.activeTheme),
    themes: (currentStatus.themes || []).map(update),
  };
  renderHome(currentStatus);
  renderThemes(currentStatus);
}

function renameDialogElements() {
  return {
    dialog: document.getElementById("renameDialog"),
    input: document.getElementById("renameThemeName"),
    error: document.getElementById("renameDialogError"),
    cancel: document.getElementById("btnRenameCancel"),
    save: document.getElementById("btnRenameSave"),
  };
}

function setRenameDialogError(message = "") {
  const { error } = renameDialogElements();
  error.textContent = message;
  error.hidden = !message;
}

function setRenameDialogSaving(saving) {
  const { dialog, input, cancel, save } = renameDialogElements();
  dialog.dataset.saving = saving ? "true" : "false";
  input.disabled = saving;
  cancel.disabled = saving;
  save.disabled = saving;
}

function closeRenameDialog() {
  const { dialog } = renameDialogElements();
  if (dialog.open) dialog.close();
}

function openRenameDialog(theme) {
  const { dialog, input } = renameDialogElements();
  renameTarget = theme;
  setRenameDialogError();
  setRenameDialogSaving(false);
  input.value = theme.name || "";
  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

async function submitRenameDialog(event) {
  event.preventDefault();
  const theme = renameTarget;
  const { input } = renameDialogElements();
  if (!theme) return;

  const name = input.value.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) {
    setRenameDialogError("主题名称需为 1 到 80 个可见字符。");
    input.focus();
    return;
  }

  let renamed = false;
  setRenameDialogError();
  setRenameDialogSaving(true);
  try {
    const result = await api.renameTheme(theme.id, name);
    if (result?.canceled) return;
    const actualName = String(result?.theme?.name || name).trim();
    updateThemeNameLocally(theme.id, actualName);
    closeRenameDialog();
    showToast(`已重命名为“${actualName}”`);
    renamed = true;
  } catch (error) {
    setRenameDialogError(friendlyError(error));
  } finally {
    setRenameDialogSaving(false);
  }
  if (renamed) refreshInBackground();
}

async function exportTheme(theme) {
  setBusy(true, `正在导出“${theme.name}”`);
  try {
    const result = await api.exportTheme(theme.id, theme.name);
    if (!result?.canceled) showToast(`已导出“${theme.name}”`);
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
}

async function deleteTheme(theme) {
  setBusy(true, `正在删除“${theme.name}”`);
  try {
    const result = await api.deleteTheme(theme.id, theme.name);
    if (result?.canceled) return;
    showToast(`已删除“${theme.name}”`);
    await refresh({ quiet: true });
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.view));
});
document.querySelectorAll("[data-view-jump]").forEach((button) => {
  button.addEventListener("click", () => switchView(button.dataset.viewJump));
});
document.querySelectorAll("[data-open-folder]").forEach((button) => {
  button.addEventListener("click", () => api.openFolder(button.dataset.openFolder));
});

document.getElementById("btnRefresh").addEventListener("click", () => refresh());
document.getElementById("btnApply").addEventListener("click", () => {
  const theme = currentStatus?.activeTheme || currentStatus?.themes?.find((item) => item.active);
  applyTheme(theme?.id, theme?.name);
});
document.getElementById("btnPause").addEventListener("click", async () => {
  setBusy(true, currentStatus?.paused ? "正在继续皮肤" : "正在暂停皮肤");
  try {
    await api.pause(!currentStatus?.paused);
    showToast(currentStatus?.paused ? "皮肤已继续" : "皮肤已暂停");
    await refresh({ quiet: true });
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
});
document.getElementById("btnRestore").addEventListener("click", async () => {
  setBusy(true, "正在恢复官方外观");
  try {
    const result = await api.restore();
    if (result?.canceled) return;
    showToast("已恢复官方外观");
    await refresh({ quiet: true });
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
});
document.getElementById("btnVerify").addEventListener("click", async () => {
  setBusy(true, "正在验证当前界面");
  try {
    await api.verify();
    showToast("验证通过，截图已生成");
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
});
document.getElementById("btnOpenLogs").addEventListener("click", () => api.openFolder("logs"));
document.getElementById("btnOpenThemes").addEventListener("click", () => api.openFolder("themes"));
document.getElementById("btnImport").addEventListener("click", async () => {
  setBusy(true, "正在导入主题");
  try {
    const result = await api.importTheme();
    if (result?.canceled) return;
    showToast(`已导入“${result.theme?.name || "新主题"}”`);
    await refresh({ quiet: true });
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
});

document.getElementById("btnChooseImage").addEventListener("click", async () => {
  try {
    const result = await api.chooseImage();
    if (result?.canceled) return;
    selectedImagePath = result.path;
    document.getElementById("selectedImageName").textContent = result.name;
    document.getElementById("themeFormState").textContent = "背景图已选择";
  } catch (error) {
    showToast(friendlyError(error), "error");
  }
});

for (const id of ["focusX", "focusY"]) {
  const input = document.getElementById(id);
  const output = document.getElementById(`${id}Value`);
  input.addEventListener("input", () => {
    output.textContent = `${input.value}%`;
  });
}

document.getElementById("themeForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedImagePath) {
    showToast("请先选择背景图", "error");
    return;
  }
  const appearance = new FormData(event.currentTarget).get("appearance") || "auto";
  const payload = {
    imagePath: selectedImagePath,
    name: document.getElementById("themeName").value,
    tagline: document.getElementById("themeTagline").value,
    appearance,
    accent: document.getElementById("themeAccent").value,
    focusX: Number(document.getElementById("focusX").value) / 100,
    focusY: Number(document.getElementById("focusY").value) / 100,
    safeArea: "auto",
    taskMode: "ambient",
  };
  setBusy(true, "正在生成主题");
  try {
    const result = await api.createTheme(payload);
    showToast(`已生成“${result.theme?.name || payload.name}”`);
    selectedImagePath = "";
    document.getElementById("selectedImageName").textContent = "尚未选择背景图";
    await refresh({ quiet: true });
    switchView("themes");
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
  }
});

document.getElementById("autoStartToggle").addEventListener("change", async (event) => {
  try {
    const result = await api.setAutoStart(event.target.checked);
    event.target.checked = Boolean(result.autoStart);
    showToast(result.autoStart ? "已启用登录后驻留" : "已关闭登录后驻留");
  } catch (error) {
    event.target.checked = !event.target.checked;
    showToast(friendlyError(error), "error");
  }
});
document.getElementById("btnOpenSource").addEventListener("click", () => api.openSource());

const renameDialog = document.getElementById("renameDialog");
renameDialog.addEventListener("cancel", (event) => {
  if (renameDialog.dataset.saving === "true") event.preventDefault();
});
renameDialog.addEventListener("close", () => {
  renameTarget = null;
  setRenameDialogError();
  setRenameDialogSaving(false);
});
renameDialog.addEventListener("click", (event) => {
  if (event.target === renameDialog && renameDialog.dataset.saving !== "true") {
    closeRenameDialog();
  }
});
document.getElementById("btnRenameCancel").addEventListener("click", closeRenameDialog);
document.getElementById("renameThemeName").addEventListener("input", () => setRenameDialogError());
document.getElementById("renameForm").addEventListener("submit", submitRenameDialog);

icons();
refresh().catch(() => {});

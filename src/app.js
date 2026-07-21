const api = window.yuexinAPI;

const viewMeta = {
  home: ["总览", "Codex 与主题运行状态"],
  themes: ["主题库", "切换、导入与导出"],
  create: ["制作主题", "组合背景图、外观参数与首页版式"],
  settings: ["设置", "托盘、目录与版本信息"],
};

let currentStatus = null;
let selectedImagePath = "";
let toastTimer = null;
let renameTarget = null;
let applyingStylePreset = false;
let applyingAutoPalette = false;
let autoPaletteBusy = false;
let statusRetryTimer = null;
let statusRetryAttempt = 0;

const STATUS_RETRY_DELAYS_MS = Object.freeze([1000, 2500, 5000, 10000, 15000]);

const STYLE_PRESETS = Object.freeze({
  garden: {
    label: "月下花园",
    appearance: "auto",
    accent: "#7D9344",
    background: "#F3F1E9",
    panel: "#FEFDF9",
    panelAlt: "#FFFFFF",
    accentAlt: "#9AAF5B",
    secondary: "#E9EFE4",
    highlight: "#F4F0E7",
    text: "#26301F",
    muted: "#6D7468",
    line: "#D8DDD2",
    focusX: 72,
    focusY: 46,
    intensity: 18,
    safeArea: "auto",
    taskMode: "ambient",
    brandSubtitle: "MOONLIT GARDEN",
    tagline: "让安静的月光陪你完成今天的工作。",
    statusText: "GARDEN SKIN ONLINE",
    quote: "MAKE SOMETHING WONDERFUL",
  },
  "void-gothic": {
    label: "虚空哥特",
    appearance: "dark",
    accent: "#C8A55A",
    background: "#0D0D0E",
    panel: "#171513",
    panelAlt: "#211D18",
    accentAlt: "#E3C27A",
    secondary: "#15120F",
    highlight: "#241B16",
    text: "#F3EAD7",
    muted: "#B5A386",
    line: "#6D5938",
    focusX: 72,
    focusY: 48,
    intensity: 30,
    safeArea: "left",
    taskMode: "banner",
    brandSubtitle: "VOID GOTHIC",
    tagline: "深黑与古铜金，为沉浸创作留出安静空间。",
    statusText: "VOID THEME ONLINE",
    quote: "BUILD IN THE QUIET",
  },
  cyber: {
    label: "赛博霓虹",
    appearance: "dark",
    accent: "#44D8D3",
    background: "#0D1722",
    panel: "#122333",
    panelAlt: "#193247",
    accentAlt: "#8B98FF",
    secondary: "#0E1F30",
    highlight: "#16374B",
    text: "#E8FFFF",
    muted: "#9ABCCB",
    line: "#35667A",
    focusX: 34,
    focusY: 44,
    intensity: 28,
    safeArea: "right",
    taskMode: "ambient",
    brandSubtitle: "NEON WORKSPACE",
    tagline: "把注意力留给真正值得解决的问题。",
    statusText: "SIGNAL STABLE",
    quote: "MAKE THE FUTURE LEGIBLE",
  },
  ocean: {
    label: "深海纸感",
    appearance: "light",
    accent: "#356A98",
    background: "#EFF5F8",
    panel: "#FBFDFE",
    panelAlt: "#FFFFFF",
    accentAlt: "#5D8DB7",
    secondary: "#E1EDF4",
    highlight: "#E8F1F6",
    text: "#1E3545",
    muted: "#638093",
    line: "#C8D9E4",
    focusX: 68,
    focusY: 42,
    intensity: 16,
    safeArea: "left",
    taskMode: "ambient",
    brandSubtitle: "DEEP BLUE PAPER",
    tagline: "用清透的层次，把复杂工作整理得更安静。",
    statusText: "FOCUS MODE READY",
    quote: "LEAVE ROOM TO THINK",
  },
  "rose-poster": {
    label: "玫瑰海报",
    appearance: "light",
    accent: "#EE6F8B",
    background: "#FFF7F6",
    panel: "#FFFDFC",
    panelAlt: "#FFFFFF",
    accentAlt: "#F6A6B7",
    secondary: "#FFF0F3",
    highlight: "#FFE4EA",
    text: "#542D39",
    muted: "#9C6A77",
    line: "#F0C9D2",
    focusX: 76,
    focusY: 44,
    intensity: 14,
    safeArea: "left",
    taskMode: "ambient",
    brandSubtitle: "ROSE POSTER",
    tagline: "与灵感一起，把今天想做的事变成现实。",
    statusText: "CODEX APP EDITION",
    quote: "MAKE YOUR DAY BLOOM",
    homeLayout: "poster",
    homeTitle: "我们该构建什么？",
    homeEyebrow: "专属定制首页皮肤",
    homeSubtitle: "与灵感一起，用灵感创造无限可能。",
    homeBadge: "CODEX APP 限定版",
    homeCardStyle: "soft",
  },
});

const PALETTE_INPUTS = Object.freeze({
  background: "themeBackground",
  panel: "themePanel",
  panelAlt: "themePanelAlt",
  accentAlt: "themeAccentAlt",
  secondary: "themeSecondary",
  highlight: "themeHighlight",
  text: "themeText",
  muted: "themeMuted",
  line: "themeLine",
});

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

function setRadioValue(name, value) {
  const input = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
}

function updateRangeOutput(id) {
  const input = document.getElementById(id);
  const output = document.getElementById(`${id}Value`);
  if (input && output) output.textContent = `${input.value}%`;
}

function updateColorOutput(id) {
  const input = document.getElementById(id);
  const output = document.querySelector(`[data-color-output="${id}"]`);
  if (input && output) output.textContent = input.value.toUpperCase();
}

function setPaletteAutoStatus(message) {
  const status = document.getElementById("paletteAutoStatus");
  if (status) status.textContent = message;
}

function updateAutoPaletteControls() {
  const button = document.getElementById("btnRefreshPalette");
  if (!button) return;
  button.disabled = autoPaletteBusy || !selectedImagePath;
  button.setAttribute("aria-busy", String(autoPaletteBusy));
}

function setAutoPaletteEnabled(enabled) {
  const input = document.getElementById("autoPaletteEnabled");
  if (input) input.checked = Boolean(enabled);
}

function isPaletteControl(input) {
  return input?.id === "themeAccent" || Object.values(PALETTE_INPUTS).includes(input?.id) || input?.name === "appearance";
}

function disableAutoPaletteForManualEdit() {
  const input = document.getElementById("autoPaletteEnabled");
  if (!input?.checked) return;
  input.checked = false;
  setPaletteAutoStatus("已保留手动色板；需要时可点击“重新取色”重新分析当前图片。");
}

function applyImagePalette(result) {
  const palette = result?.palette;
  const requiredPaletteKeys = ["accent", ...Object.keys(PALETTE_INPUTS)];
  if (!palette || !requiredPaletteKeys.every((key) => /^#[0-9a-f]{6}$/i.test(String(palette[key] || "")))) {
    throw new Error("自动取色结果无效，请换一张图片后重试。");
  }

  applyingAutoPalette = true;
  try {
    document.getElementById("themeAccent").value = palette.accent;
    for (const [key, inputId] of Object.entries(PALETTE_INPUTS)) {
      document.getElementById(inputId).value = palette[key];
      updateColorOutput(inputId);
    }
    setRadioValue("appearance", result.appearance === "dark" ? "dark" : "light");
    markStylePreset();
  } finally {
    applyingAutoPalette = false;
  }
}

async function analyzeSelectedImagePalette() {
  if (!selectedImagePath) {
    showToast("请先选择背景图", "error");
    return null;
  }

  autoPaletteBusy = true;
  updateAutoPaletteControls();
  setPaletteAutoStatus("正在分析图片主色、辅助色与明暗倾向…");
  try {
    const result = await api.analyzeImagePalette(selectedImagePath);
    applyImagePalette(result);
    const appearanceLabel = result.appearance === "dark" ? "深色" : "浅色";
    const dominant = result.diagnostics?.dominant ? ` 主色 ${result.diagnostics.dominant}` : "";
    setPaletteAutoStatus(`已生成${appearanceLabel}协调色板。${dominant}；可继续手动微调。`);
    document.getElementById("themeFormState").textContent = `已按图片自动取色并切换为${appearanceLabel}外观`;
    return result;
  } catch (error) {
    setPaletteAutoStatus("自动取色失败；可更换图片或保留当前手动色板。");
    showToast(friendlyError(error), "error");
    return null;
  } finally {
    autoPaletteBusy = false;
    updateAutoPaletteControls();
  }
}

function markStylePreset(activeId = null) {
  document.querySelectorAll("[data-style-preset]").forEach((button) => {
    const active = button.dataset.stylePreset === activeId;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function updateHomeLayoutControls() {
  const layout = document.querySelector('input[name="homeLayout"]:checked')?.value || "classic";
  const posterControls = document.getElementById("homePosterControls");
  const description = document.getElementById("homeLayoutDescription");
  const isPoster = layout === "poster";
  if (posterControls) posterControls.hidden = !isPoster;
  if (description) {
    description.textContent = isPoster
      ? "把原生欢迎区与四张建议卡整理到同一张海报中；卡片仍是 Codex 原生操作。"
      : "保留当前简洁首页，只使用背景、安全区与原生建议卡。";
  }
}

function applyStylePreset(presetId) {
  const preset = STYLE_PRESETS[presetId];
  if (!preset) return;
  applyingStylePreset = true;
  try {
    setAutoPaletteEnabled(false);
    document.getElementById("themeAccent").value = preset.accent;
    for (const [key, inputId] of Object.entries(PALETTE_INPUTS)) {
      document.getElementById(inputId).value = preset[key];
      updateColorOutput(inputId);
    }
    document.getElementById("focusX").value = String(preset.focusX);
    document.getElementById("focusY").value = String(preset.focusY);
    document.getElementById("themeIntensity").value = String(preset.intensity);
    document.getElementById("themeSubtitle").value = preset.brandSubtitle;
    document.getElementById("themeTagline").value = preset.tagline;
    document.getElementById("themeStatusText").value = preset.statusText;
    document.getElementById("themeQuote").value = preset.quote;
    document.getElementById("homePosterTitle").value = preset.homeTitle || "我们该构建什么？";
    document.getElementById("homePosterEyebrow").value = preset.homeEyebrow || preset.brandSubtitle;
    document.getElementById("homePosterSubtitle").value = preset.homeSubtitle || preset.tagline;
    document.getElementById("homePosterBadge").value = preset.homeBadge || preset.statusText;
    setRadioValue("appearance", preset.appearance);
    setRadioValue("safeArea", preset.safeArea);
    setRadioValue("taskMode", preset.taskMode);
    setRadioValue("homeLayout", preset.homeLayout || "classic");
    setRadioValue("homeCardStyle", preset.homeCardStyle || "soft");
    for (const id of ["focusX", "focusY", "themeIntensity"]) updateRangeOutput(id);
    updateHomeLayoutControls();
    markStylePreset(presetId);
    document.getElementById("themeFormState").textContent = `已套用“${preset.label}”模板，可继续微调`;
    setPaletteAutoStatus("已保留模板色板；打开自动取色或点击“重新取色”可按背景图重新生成。");
  } finally {
    applyingStylePreset = false;
  }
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

function setPreviewImage(image, themeId, alt) {
  const container = image.parentElement;
  image.alt = alt;
  image.classList.remove("image-unavailable");
  container?.classList.remove("image-unavailable");
  image.onload = () => {
    image.classList.remove("image-unavailable");
    container?.classList.remove("image-unavailable");
  };
  image.onerror = () => {
    image.removeAttribute("src");
    image.alt = "";
    image.classList.add("image-unavailable");
    container?.classList.add("image-unavailable");
  };
  image.src = previewUrl(themeId);
}

function statusText(status) {
  if (status.paused) return "已暂停";
  if (status.running) return "运行中";
  if (status.codexRunning) return "普通启动";
  return "未启动";
}

function isSkinOperationBusy(error) {
  return /Another Codex Dream Skin[\s\S]*operation is already running/i.test(String(error?.message || error || ""));
}

function clearStatusRetry(resetAttempt = true) {
  if (statusRetryTimer) {
    window.clearTimeout(statusRetryTimer);
    statusRetryTimer = null;
  }
  if (resetAttempt) statusRetryAttempt = 0;
}

function scheduleStatusRetry() {
  if (statusRetryTimer || statusRetryAttempt >= STATUS_RETRY_DELAYS_MS.length) return null;
  const delay = STATUS_RETRY_DELAYS_MS[statusRetryAttempt];
  const retry = {
    attempt: statusRetryAttempt + 1,
    total: STATUS_RETRY_DELAYS_MS.length,
    delay,
    delaySeconds: Math.ceil(delay / 1000),
  };
  statusRetryAttempt += 1;
  statusRetryTimer = window.setTimeout(() => {
    statusRetryTimer = null;
    void refresh({ quiet: true, retrying: true }).catch(() => {});
  }, delay);
  return retry;
}

function renderUnavailableStatus(error, retry = null) {
  const busy = isSkinOperationBusy(error);
  const status = busy ? "操作进行中" : "状态不可用";
  const detail = busy
    ? retry
      ? `${retry.delaySeconds} 秒后自动刷新（${retry.attempt}/${retry.total}）`
      : "请等待当前操作结束后刷新"
    : "可点击右上角刷新";

  document.getElementById("codexStatus").textContent = busy ? "等待完成" : "暂不可用";
  document.getElementById("codexVersion").textContent = detail;
  document.getElementById("skinStatus").textContent = status;
  document.getElementById("skinPort").textContent = detail;
  document.getElementById("checkSession").textContent = detail;
  document.getElementById("btnPause").disabled = true;
  document.getElementById("btnVerify").disabled = true;
  document.getElementById("btnRestore").disabled = true;

  const dot = document.getElementById("sidebarDot");
  dot.className = "status-dot paused";
  document.getElementById("sidebarState").textContent = status;
  const badge = document.getElementById("connectionBadge");
  badge.textContent = status;
  badge.className = "connection-badge paused";
  icons();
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
  setPreviewImage(preview, active?.id, `${active?.name || "当前主题"}预览`);
  document.getElementById("previewEyebrow").textContent = active?.subtitle || "YUEXIN MIAO";
  document.getElementById("previewTitle").textContent = active?.name || "月薪喵";
  document.getElementById("previewTagline").textContent = active?.tagline || "今天也要可爱地完成任务。";

  document.getElementById("checkCodex").textContent = status.codexInstalled ? "已识别" : "未找到";
  document.getElementById("checkInstall").textContent = status.installed ? "已初始化" : "首次应用时建立";
  document.getElementById("checkNode").textContent = status.nodeVersion ? `v${status.nodeVersion}`.replace(/^vv/, "v") : "未找到";
  document.getElementById("checkSession").textContent = status.sessionVerified
    ? "已验证"
    : status.codexRunning
      ? "普通启动（不会自动重启）"
      : "未连接";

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
    setPreviewImage(image, theme.id, `${theme.name}预览`);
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
  document.getElementById("buildText").textContent = status.portable
    ? "Windows x64 便携版"
    : status.packaged
      ? "Windows x64 安装版"
      : "Windows x64 开发版";
}

async function refresh({ quiet = false, retrying = false } = {}) {
  if (!retrying) clearStatusRetry();
  if (!quiet) setBusy(true, "正在读取本机状态");
  try {
    currentStatus = await api.status();
    clearStatusRetry();
    renderHome(currentStatus);
    renderThemes(currentStatus);
    renderSettings(currentStatus);
    return currentStatus;
  } catch (error) {
    const busy = isSkinOperationBusy(error);
    const retry = busy ? scheduleStatusRetry() : null;
    renderUnavailableStatus(error, retry);
    if (busy) {
      if (!retrying || !retry) {
        showToast(
          retry
            ? `另一项皮肤操作正在进行，已自动为你重试（${retry.attempt}/${retry.total}）。`
            : "另一项皮肤操作仍在进行，请稍后点击刷新。",
          "error",
        );
      }
    } else {
      showToast(friendlyError(error), "error");
    }
    throw error;
  } finally {
    if (!quiet) setBusy(false);
  }
}

function refreshInBackground() {
  void refresh({ quiet: true }).catch((error) => {
    if (isSkinOperationBusy(error)) return;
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

function removeThemeLocally(themeId) {
  if (!currentStatus || !themeId) return;
  currentStatus = {
    ...currentStatus,
    activeTheme: currentStatus.activeTheme?.id === themeId ? null : currentStatus.activeTheme,
    themes: (currentStatus.themes || []).filter((theme) => theme?.id !== themeId),
  };
  renderHome(currentStatus);
  renderThemes(currentStatus);
}

function upsertThemeLocally(theme, { active = false } = {}) {
  if (!currentStatus || !theme?.id) return;
  const nextTheme = { ...theme, active: Boolean(active || theme.active) };
  const themes = (currentStatus.themes || [])
    .filter((item) => item?.id !== nextTheme.id)
    .map((item) => (active ? { ...item, active: false } : item));
  themes.unshift(nextTheme);
  currentStatus = {
    ...currentStatus,
    activeTheme: active ? nextTheme : currentStatus.activeTheme,
    themes,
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
  let shouldRefresh = false;
  try {
    const result = await api.deleteTheme(theme.id, theme.name);
    if (result?.canceled) return;
    removeThemeLocally(result?.deletedThemeId || theme.id);
    showToast(`已删除“${theme.name}”`);
    shouldRefresh = true;
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
    if (shouldRefresh) refreshInBackground();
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

document.getElementById("btnRefresh").addEventListener("click", () => {
  void refresh().catch(() => {});
});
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
    updateAutoPaletteControls();
    if (document.getElementById("autoPaletteEnabled")?.checked) {
      await analyzeSelectedImagePalette();
    } else {
      document.getElementById("themeFormState").textContent = "背景图已选择，可使用当前手动色板";
      setPaletteAutoStatus("已选择背景图；自动取色已关闭，可点击“重新取色”按图片生成色板。");
    }
  } catch (error) {
    showToast(friendlyError(error), "error");
  }
});

document.getElementById("btnRefreshPalette").addEventListener("click", () => {
  void analyzeSelectedImagePalette();
});

document.getElementById("autoPaletteEnabled").addEventListener("change", (event) => {
  if (event.target.checked) {
    if (selectedImagePath) void analyzeSelectedImagePalette();
    else setPaletteAutoStatus("自动取色已开启；选择背景图后会自动生成协调色板。");
    return;
  }
  setPaletteAutoStatus("自动取色已关闭；将保留当前色板，仍可点击“重新取色”手动分析。");
});

document.querySelectorAll("[data-style-preset]").forEach((button) => {
  button.addEventListener("click", () => applyStylePreset(button.dataset.stylePreset));
});

for (const id of ["focusX", "focusY", "themeIntensity"]) {
  const input = document.getElementById(id);
  input.addEventListener("input", () => {
    updateRangeOutput(id);
  });
}

for (const id of Object.values(PALETTE_INPUTS)) {
  const input = document.getElementById(id);
  updateColorOutput(id);
  input.addEventListener("input", () => updateColorOutput(id));
}

document.querySelectorAll("#themeForm input").forEach((input) => {
  input.addEventListener(input.type === "radio" || input.type === "color" ? "change" : "input", () => {
    if (applyingStylePreset || applyingAutoPalette) return;
    markStylePreset();
    if (isPaletteControl(input)) disableAutoPaletteForManualEdit();
  });
});

document.querySelectorAll('input[name="homeLayout"]').forEach((input) => {
  input.addEventListener("change", updateHomeLayoutControls);
});
updateHomeLayoutControls();
updateAutoPaletteControls();

document.getElementById("themeForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedImagePath) {
    showToast("请先选择背景图", "error");
    return;
  }
  const formData = new FormData(event.currentTarget);
  const appearance = formData.get("appearance") || "auto";
  const payload = {
    imagePath: selectedImagePath,
    name: document.getElementById("themeName").value,
    tagline: document.getElementById("themeTagline").value,
    brandSubtitle: document.getElementById("themeSubtitle").value,
    statusText: document.getElementById("themeStatusText").value,
    quote: document.getElementById("themeQuote").value,
    appearance,
    homeLayout: formData.get("homeLayout") || "classic",
    homeTitle: document.getElementById("homePosterTitle").value,
    homeEyebrow: document.getElementById("homePosterEyebrow").value,
    homeSubtitle: document.getElementById("homePosterSubtitle").value,
    homeBadge: document.getElementById("homePosterBadge").value,
    homeCardStyle: formData.get("homeCardStyle") || "soft",
    accent: document.getElementById("themeAccent").value,
    focusX: Number(document.getElementById("focusX").value) / 100,
    focusY: Number(document.getElementById("focusY").value) / 100,
    intensity: Number(document.getElementById("themeIntensity").value) / 100,
    safeArea: formData.get("safeArea") || "auto",
    taskMode: formData.get("taskMode") || "auto",
    background: document.getElementById("themeBackground").value,
    panel: document.getElementById("themePanel").value,
    panelAlt: document.getElementById("themePanelAlt").value,
    accentAlt: document.getElementById("themeAccentAlt").value,
    secondary: document.getElementById("themeSecondary").value,
    highlight: document.getElementById("themeHighlight").value,
    text: document.getElementById("themeText").value,
    muted: document.getElementById("themeMuted").value,
    line: document.getElementById("themeLine").value,
  };
  setBusy(true, "正在生成并应用主题");
  let shouldRefresh = false;
  try {
    const created = await api.createTheme(payload);
    if (created?.canceled) return;
    const theme = created?.theme;
    if (!theme?.id) throw new Error("主题已生成，但未收到可应用的主题标识。");
    const applied = await api.apply(theme.id);
    if (applied?.canceled) {
      upsertThemeLocally(theme);
      showToast(`已生成“${theme.name || payload.name}”，可在主题库中再次应用。`, "error");
      shouldRefresh = true;
      switchView("themes");
      return;
    }
    upsertThemeLocally(applied?.activeTheme || theme, { active: true });
    showToast(`已生成并应用“${theme.name || payload.name}”`);
    selectedImagePath = "";
    document.getElementById("selectedImageName").textContent = "尚未选择背景图";
    setPaletteAutoStatus("选择图片后会提取主色、辅助色与明暗外观，生成一套协调的完整色板。");
    updateAutoPaletteControls();
    switchView("themes");
    shouldRefresh = true;
  } catch (error) {
    showToast(friendlyError(error), "error");
  } finally {
    setBusy(false);
    if (shouldRefresh) refreshInBackground();
  }
});

document.getElementById("autoStartToggle").addEventListener("change", async (event) => {
  try {
    const result = await api.setAutoStart(event.target.checked);
    event.target.checked = Boolean(result.autoStart);
    showToast(
      result.autoStart
        ? "已开启开机自启动；下次登录会自动启动 Codex 并恢复当前皮肤。"
        : "已关闭开机自启动。",
    );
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

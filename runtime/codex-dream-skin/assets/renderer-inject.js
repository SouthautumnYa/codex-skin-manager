((cssText, artDataUrl, rawConfig) => {
  const STATE_KEY = "__CODEX_DREAM_SKIN_STATE__";
  const STYLE_ID = "codex-dream-skin-style";
  const CHROME_ID = "codex-dream-skin-chrome";
  const HOME_NOTE_ID = "codex-dream-skin-home-note";
  const HOME_POSTER_ID = "codex-dream-skin-home-poster";
  const HOME_POSTER_THUMB_ID = "codex-dream-skin-home-poster-thumb";
  const ROOT_CLASSES = [
    "codex-dream-skin",
    "dream-theme-light",
    "dream-theme-dark",
    "dream-art-wide",
    "dream-art-standard",
    "dream-focus-left",
    "dream-focus-center",
    "dream-focus-right",
    "dream-safe-left",
    "dream-safe-center",
    "dream-safe-right",
    "dream-safe-none",
    "dream-task-ambient",
    "dream-task-banner",
    "dream-task-off",
    "dream-home-poster",
    "dream-home-cards-soft",
    "dream-home-cards-glass",
    "dream-home-cards-solid",
  ];
  const ROOT_PROPERTIES = [
    "--dream-art",
    "--dream-art-position",
    "--dream-focus-x",
    "--dream-focus-y",
    "--dream-accent",
    "--dream-accent-alt",
    "--dream-accent-ink",
    "--dream-image-luma",
    "--dream-canvas",
    "--dream-surface",
    "--dream-surface-raised",
    "--dream-sidebar",
    "--dream-text",
    "--dream-text-muted",
    "--dream-line",
    "--dream-highlight",
    "--dream-ambient-opacity",
  ];
  const PALETTE_PROPERTIES = {
    background: "--dream-canvas",
    panel: "--dream-surface",
    panelAlt: "--dream-surface-raised",
    accent: "--dream-accent",
    accentAlt: "--dream-accent-alt",
    secondary: "--dream-sidebar",
    highlight: "--dream-highlight",
    text: "--dream-text",
    muted: "--dream-text-muted",
    line: "--dream-line",
  };
  const HOME_UTILITY_CLASS = "dream-home-utility";
  const HOME_LAYOUT_MARKERS = [
    "dream-home-hero-frame",
    "dream-home-hero",
    "dream-home-hero-content",
    "dream-home-hero-copy",
    "dream-home-suggestions-slot",
    "dream-home-heading",
  ];
  const installToken = {};
  let samplingNativeShell = false;
  let observer = null;
  window.__CODEX_DREAM_SKIN_DISABLED__ = false;

  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, Number(value)));
  const luminance = (red, green, blue) => {
    const linear = [red, green, blue].map((value) => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  };
  const parseHexColor = (candidate) => {
    const match = /^#([\da-f]{6})$/i.exec(String(candidate || "").trim());
    if (!match) return null;
    return [
      Number.parseInt(match[1].slice(0, 2), 16),
      Number.parseInt(match[1].slice(2, 4), 16),
      Number.parseInt(match[1].slice(4, 6), 16),
    ];
  };
  const contrastRatio = (first, second) => {
    const firstLuma = luminance(...first);
    const secondLuma = luminance(...second);
    return (Math.max(firstLuma, secondLuma) + .05) / (Math.min(firstLuma, secondLuma) + .05);
  };
  const defaultProfile = {
    appearance: "dark",
    accent: [108, 131, 142],
    focusX: .5,
    focusY: .5,
    aspect: 1.6,
    luma: .32,
    safeArea: "center",
  };

  const normalizeConfig = (value) => {
    const config = value && typeof value === "object" ? value : {};
    const art = config.art && typeof config.art === "object" ? config.art : {};
    const hasNumber = (candidate) =>
      (typeof candidate === "number" || (typeof candidate === "string" && candidate.trim() !== "")) &&
      Number.isFinite(Number(candidate));
    const paletteSource = config.palette && typeof config.palette === "object" ? config.palette : {};
    const safeColor = (candidate) => {
      const text = typeof candidate === "string" ? candidate.trim() : "";
      return /^(?:#[\da-f]{3,8}|(?:rgb|hsl|oklch|oklab)\([^;{}]{1,96}\))$/i.test(text)
        ? text
        : null;
    };
    const palette = Object.fromEntries(
      Object.keys(PALETTE_PROPERTIES).map((key) => [key, safeColor(paletteSource[key])]),
    );
    const shortText = (candidate, maxLength) => {
      const text = typeof candidate === "string" ? candidate.trim() : "";
      return text && text.length <= maxLength && !/[\u0000-\u001f]/.test(text) ? text : "";
    };
    const appearance = ["auto", "light", "dark"].includes(config.appearance)
      ? config.appearance
      : "auto";
    const safeArea = ["auto", "left", "right", "center", "none"].includes(art.safeArea)
      ? art.safeArea
      : "auto";
    const taskMode = ["auto", "ambient", "banner", "off"].includes(art.taskMode)
      ? art.taskMode
      : "auto";
    const content = {
      brandSubtitle: shortText(config.brandSubtitle, 80),
      tagline: shortText(config.tagline, 120),
      statusText: shortText(config.statusText, 80),
      quote: shortText(config.quote, 120),
    };
    const homeSource = config.home && typeof config.home === "object" && !Array.isArray(config.home)
      ? config.home
      : {};
    const home = {
      layout: homeSource.layout === "poster" ? "poster" : "classic",
      title: shortText(homeSource.title, 80),
      eyebrow: shortText(homeSource.eyebrow, 80) || content.brandSubtitle,
      subtitle: shortText(homeSource.subtitle, 120) || content.tagline,
      badge: shortText(homeSource.badge, 80) || content.statusText,
      cardStyle: ["soft", "glass", "solid"].includes(homeSource.cardStyle)
        ? homeSource.cardStyle
        : "soft",
    };
    const metadataRatio = Number(config?.artMetadata?.ratio);
    return {
      appearance,
      safeArea,
      taskMode,
      focusX: hasNumber(art.focusX) ? clamp(art.focusX) : null,
      focusY: hasNumber(art.focusY) ? clamp(art.focusY) : null,
      intensity: hasNumber(art.intensity) ? clamp(art.intensity) : null,
      palette,
      content,
      home,
      initialAspect: Number.isFinite(metadataRatio) && metadataRatio > 0 ? metadataRatio : null,
    };
  };

  const previous = window[STATE_KEY];
  if (previous?.observer) previous.observer.disconnect();
  if (previous?.timer) clearInterval(previous.timer);
  if (previous?.scheduler?.timeout) clearTimeout(previous.scheduler.timeout);
  if (previous?.artUrl) URL.revokeObjectURL(previous.artUrl);
  const artUrl = (() => {
    const comma = artDataUrl.indexOf(",");
    const binary = atob(artDataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const mime = /^data:([^;,]+)/.exec(artDataUrl)?.[1] || "image/png";
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  })();
  const config = normalizeConfig(rawConfig);
  let profile = {
    ...defaultProfile,
    aspect: config.initialAspect ?? defaultProfile.aspect,
  };
  const existingStyle = document.getElementById(STYLE_ID);
  if (existingStyle) {
    existingStyle.textContent = cssText;
    existingStyle.dataset.dreamVersion = "6";
  }

  const analyzeArt = () => new Promise((resolve) => {
    if (typeof Image !== "function") {
      resolve(defaultProfile);
      return;
    }
    const image = new Image();
    image.onload = () => {
      try {
        const width = 48;
        const height = Math.max(12, Math.round(width * image.naturalHeight / image.naturalWidth));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext?.("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable");
        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        let count = 0;
        let totalRed = 0;
        let totalGreen = 0;
        let totalBlue = 0;
        let totalBrightness = 0;
        const samples = [];
        const sampleMap = new Array(width * height);
        for (let offset = 0; offset < pixels.length; offset += 4) {
          if (pixels[offset + 3] < 96) continue;
          const red = pixels[offset];
          const green = pixels[offset + 1];
          const blue = pixels[offset + 2];
          const light = (.2126 * red + .7152 * green + .0722 * blue) / 255;
          const sample = { red, green, blue, light, index: offset / 4 };
          samples.push(sample);
          sampleMap[sample.index] = sample;
          totalRed += red;
          totalGreen += green;
          totalBlue += blue;
          totalBrightness += light;
          count += 1;
        }
        if (!count) throw new Error("Image contains no opaque pixels");
        const average = [totalRed / count, totalGreen / count, totalBlue / count];
        const averageBrightness = totalBrightness / count;
        const information = (start, end) => {
          let total = 0;
          let totalSquared = 0;
          let edges = 0;
          let edgeCount = 0;
          let sampleCount = 0;
          for (let y = 0; y < height; y += 1) {
            for (let x = start; x < end; x += 1) {
              const sample = sampleMap[y * width + x];
              if (!sample) continue;
              total += sample.light;
              totalSquared += sample.light * sample.light;
              sampleCount += 1;
              const previousSample = x > start ? sampleMap[y * width + x - 1] : null;
              const above = y > 0 ? sampleMap[(y - 1) * width + x] : null;
              if (previousSample) { edges += Math.abs(sample.light - previousSample.light); edgeCount += 1; }
              if (above) { edges += Math.abs(sample.light - above.light); edgeCount += 1; }
            }
          }
          const mean = sampleCount ? total / sampleCount : 0;
          const variance = sampleCount ? Math.max(0, totalSquared / sampleCount - mean * mean) : 1;
          return Math.sqrt(variance) * .58 + (edgeCount ? edges / edgeCount : 1) * .42;
        };
        const zoneWidth = Math.max(1, Math.floor(width * .38));
        const leftInformation = information(0, zoneWidth);
        const rightInformation = information(width - zoneWidth, width);
        let safeArea = "center";
        if (leftInformation < rightInformation * .86) safeArea = "left";
        else if (rightInformation < leftInformation * .86) safeArea = "right";
        let focusWeight = 0;
        let focusX = 0;
        let focusY = 0;
        let accentWeight = 0;
        let accent = [0, 0, 0];
        for (const sample of samples) {
          const x = sample.index % width;
          const y = Math.floor(sample.index / width);
          const difference = Math.sqrt(
            (sample.red - average[0]) ** 2 +
            (sample.green - average[1]) ** 2 +
            (sample.blue - average[2]) ** 2,
          ) / 441.7;
          const saliency = .03 + difference ** 1.35;
          focusX += (x / Math.max(1, width - 1)) * saliency;
          focusY += (y / Math.max(1, height - 1)) * saliency;
          focusWeight += saliency;
          const max = Math.max(sample.red, sample.green, sample.blue);
          const min = Math.min(sample.red, sample.green, sample.blue);
          const saturation = max ? (max - min) / max : 0;
          const usableLight = 1 - Math.min(1, Math.abs(sample.light - .46) / .54);
          const weight = saturation ** 2 * (.15 + usableLight);
          accent[0] += sample.red * weight;
          accent[1] += sample.green * weight;
          accent[2] += sample.blue * weight;
          accentWeight += weight;
        }
        const resolvedAccent = accentWeight > 1
          ? accent.map((channel) => Math.round(channel / accentWeight))
          : average.map((channel) => Math.round(channel));
        let resolvedFocusX = clamp(focusX / focusWeight);
        if (safeArea === "left") resolvedFocusX = Math.max(.64, resolvedFocusX);
        if (safeArea === "right") resolvedFocusX = Math.min(.36, resolvedFocusX);
        resolve({
          appearance: averageBrightness >= .58 ? "light" : "dark",
          accent: resolvedAccent,
          focusX: resolvedFocusX,
          focusY: clamp(focusY / focusWeight),
          aspect: image.naturalWidth / Math.max(1, image.naturalHeight),
          luma: clamp(averageBrightness),
          safeArea,
        });
      } catch {
        resolve(defaultProfile);
      }
    };
    image.onerror = () => resolve(defaultProfile);
    image.src = artUrl;
  });

  const detectShellAppearance = () => {
    const root = document.documentElement;
    const body = document.body;
    const classes = `${root?.className || ""} ${body?.className || ""}`
      .toLowerCase()
      .replace(/\bdream-theme-(?:dark|light)\b/g, "");
    if (/\b(dark|electron-dark|theme-dark|appearance-dark)\b/.test(classes)) return "dark";
    if (/\b(light|electron-light|theme-light|appearance-light)\b/.test(classes)) return "light";

    const dataTheme = (
      root?.getAttribute?.("data-theme") ||
      root?.getAttribute?.("data-appearance") ||
      root?.getAttribute?.("data-color-mode") ||
      body?.getAttribute?.("data-theme") ||
      body?.getAttribute?.("data-appearance") ||
      ""
    ).toLowerCase();
    if (dataTheme.includes("dark")) return "dark";
    if (dataTheme.includes("light")) return "light";

    try {
      const hadSkin = root?.classList?.contains?.("codex-dream-skin");
      const savedSkinClasses = hadSkin
        ? ROOT_CLASSES.filter((className) => root.classList.contains(className))
        : [];
      samplingNativeShell = true;
      if (hadSkin) root.classList.remove(...ROOT_CLASSES);
      try {
        const colorScheme = getComputedStyle(root).colorScheme || "";
        if (colorScheme.includes("dark") && !colorScheme.includes("light")) return "dark";
        if (colorScheme.includes("light") && !colorScheme.includes("dark")) return "light";
      } finally {
        if (hadSkin) root.classList.add(...savedSkinClasses);
        observer?.takeRecords?.();
        samplingNativeShell = false;
      }
    } catch {
      samplingNativeShell = false;
    }
    try {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {}
    return "light";
  };

  const findHomeHeading = (home) => {
    if (!home) return null;
    const candidates = Array.from(home.querySelectorAll(
      '[data-feature="game-source"], [data-testid="home-title"], h1, [role="heading"][aria-level="1"]',
    ));
    return candidates.find((candidate) => {
      const text = String(candidate.textContent || "").trim();
      return Boolean(text) && text.length <= 180 && !candidate.closest("aside, nav");
    }) || null;
  };

  const findHomeSuggestions = (home) => {
    if (!home) return null;
    const candidates = Array.from(home.querySelectorAll(
      '[data-testid="home-suggestions"], [data-feature="home-suggestions"], [class*="home-suggestions"]',
    ));
    return candidates.find((candidate) => candidate.querySelectorAll("button").length >= 2) || null;
  };

  const sharedAncestor = (first, second, boundary) => {
    if (!first || !second || !boundary) return null;
    let current = first;
    while (current && current !== boundary) {
      if (current.contains(second)) return current;
      current = current.parentElement;
    }
    return null;
  };

  const directChildWithin = (ancestor, descendant) => {
    if (!ancestor || !descendant || !ancestor.contains(descendant)) return null;
    if (ancestor === descendant) return descendant;
    let current = descendant;
    while (current.parentElement && current.parentElement !== ancestor) current = current.parentElement;
    return current.parentElement === ancestor ? current : null;
  };

  const resolveHomeLayout = (home) => {
    const heading = findHomeHeading(home);
    const suggestions = findHomeSuggestions(home);
    const legacyHero = home?.firstElementChild?.firstElementChild?.firstElementChild || null;
    let hero = legacyHero && [heading, suggestions].every((node) => !node || legacyHero.contains(node))
      ? legacyHero
      : null;
    if (!hero && heading && suggestions) {
      const shared = sharedAncestor(heading, suggestions, home);
      if (shared && shared !== home) hero = shared;
    }
    if (!hero && legacyHero) hero = legacyHero;
    return {
      home,
      frame: hero?.parentElement && hero.parentElement !== home ? hero.parentElement : null,
      hero,
      heading,
      suggestions,
      content: hero && heading ? directChildWithin(hero, heading) : null,
      copy: hero && heading
        ? directChildWithin(directChildWithin(hero, heading), heading)
        : null,
      suggestionsSlot: hero && suggestions ? directChildWithin(hero, suggestions) : null,
    };
  };

  const findHomeLayout = () => {
    let best = null;
    for (const home of document.querySelectorAll('[role="main"]')) {
      const layout = resolveHomeLayout(home);
      const hasHomeIcon = Boolean(home.querySelector('[data-testid="home-icon"]'));
      const hasHomeContent = Boolean(layout.heading && layout.suggestions);
      if (!hasHomeIcon && !hasHomeContent) continue;
      const score = (hasHomeIcon ? 6 : 0) + (layout.heading ? 2 : 0) + (layout.suggestions ? 3 : 0) + (layout.hero ? 1 : 0);
      if (!best || score > best.score) best = { layout, score };
    }
    return best?.layout || null;
  };

  const syncHomeLayoutMarkers = (layout) => {
    const markerTargets = [
      ["dream-home-hero-frame", layout?.frame],
      ["dream-home-hero", layout?.hero],
      ["dream-home-hero-content", layout?.content],
      ["dream-home-hero-copy", layout?.copy],
      ["dream-home-suggestions-slot", layout?.suggestionsSlot],
      ["dream-home-heading", layout?.heading],
    ];
    for (const [marker, target] of markerTargets) {
      document.querySelectorAll(`.${marker}`).forEach((node) => {
        if (node !== target) node.classList.remove(marker);
      });
      if (target && !target.classList.contains(marker)) target.classList.add(marker);
    }
  };

  const clearSkinDom = () => {
    const root = document.documentElement;
    root?.classList.remove(...ROOT_CLASSES);
    for (const property of ROOT_PROPERTIES) root?.style.removeProperty(property);
    document.querySelectorAll(".dream-home").forEach((node) => node.classList.remove("dream-home"));
    document.querySelectorAll(".dream-task").forEach((node) => node.classList.remove("dream-task"));
    document.querySelectorAll(".dream-home-shell").forEach((node) => node.classList.remove("dream-home-shell"));
    document.querySelectorAll(`.${HOME_UTILITY_CLASS}`).forEach((node) => node.classList.remove(HOME_UTILITY_CLASS));
    for (const marker of HOME_LAYOUT_MARKERS) {
      document.querySelectorAll(`.${marker}`).forEach((node) => node.classList.remove(marker));
    }
    document.querySelectorAll(".dream-home-title-overridden").forEach((node) => {
      node.classList.remove("dream-home-title-overridden", "dream-home-title-with-project");
      node.querySelectorAll(".dream-home-title-custom, .dream-home-title-subtitle").forEach((child) => child.remove());
      delete node.dataset.dreamPosterOriginalTitle;
    });
    document.getElementById(HOME_NOTE_ID)?.remove();
    document.getElementById(HOME_POSTER_ID)?.remove();
    document.getElementById(HOME_POSTER_THUMB_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(CHROME_ID)?.remove();
  };

  const applyProfile = (root) => {
    const focusX = config.focusX ?? profile.focusX;
    const focusY = config.focusY ?? profile.focusY;
    const requestedAppearance = config.appearance === "auto" ? detectShellAppearance() : config.appearance;
    const paletteSurface = parseHexColor(config.palette.panel) || parseHexColor(config.palette.background);
    const paletteText = parseHexColor(config.palette.text);
    const hasUnsafePaletteContrast = Boolean(paletteSurface && paletteText && contrastRatio(paletteSurface, paletteText) < 3.5);
    // Older automatic palettes could mark a medium-light panel as dark and
    // pair it with white text.  Ignore that incoherent surface set while
    // retaining its extracted accents, so saved themes become readable again.
    const palette = hasUnsafePaletteContrast
      ? {
        ...config.palette,
        background: null,
        panel: null,
        panelAlt: null,
        secondary: null,
        highlight: null,
        text: null,
        muted: null,
        line: null,
      }
      : config.palette;
    const appearance = hasUnsafePaletteContrast
      ? (paletteSurface && luminance(...paletteSurface) >= .32 ? "light" : "dark")
      : requestedAppearance;
    const focus = focusX < .4 ? "left" : focusX > .6 ? "right" : "center";
    // A manually selected focal point is a stronger signal than the low-detail
    // heuristic from the downsampled image.  This keeps copy on the calm side
    // of portraits/characters instead of placing it across the subject.
    const automaticSafeArea = focus === "left" ? "right"
      : focus === "right" ? "left"
      : profile.safeArea || "center";
    const safeArea = config.safeArea === "auto" ? automaticSafeArea : config.safeArea;
    const taskMode = config.taskMode === "auto"
      ? profile.aspect >= 2.25 ? "banner" : "ambient"
      : config.taskMode;
    for (const [key, property] of Object.entries(PALETTE_PROPERTIES)) {
      if (palette[key]) root.style.setProperty(property, palette[key]);
      else root.style.removeProperty(property);
    }
    if (config.intensity === null) root.style.removeProperty("--dream-ambient-opacity");
    else root.style.setProperty("--dream-ambient-opacity", config.intensity.toFixed(3));

    const accent = palette.accent || `rgb(${profile.accent.join(" ")})`;
    const hexAccent = /^#([\da-f]{6})$/i.exec(palette.accent || "");
    const accentChannels = hexAccent
      ? [
        Number.parseInt(hexAccent[1].slice(0, 2), 16),
        Number.parseInt(hexAccent[1].slice(2, 4), 16),
        Number.parseInt(hexAccent[1].slice(4, 6), 16),
      ]
      : profile.accent;
    const accentInk = luminance(...accentChannels) > .42 ? "rgb(26 24 28)" : "rgb(250 248 251)";
    root.classList.toggle("dream-theme-light", appearance === "light");
    root.classList.toggle("dream-theme-dark", appearance === "dark");
    root.classList.toggle("dream-art-wide", profile.aspect >= 1.75);
    root.classList.toggle("dream-art-standard", profile.aspect < 1.75);
    for (const value of ["left", "center", "right"]) {
      root.classList.toggle(`dream-focus-${value}`, focus === value);
    }
    for (const value of ["left", "center", "right", "none"]) {
      root.classList.toggle(`dream-safe-${value}`, safeArea === value);
    }
    for (const value of ["ambient", "banner", "off"]) {
      root.classList.toggle(`dream-task-${value}`, taskMode === value);
    }
    const isPoster = config.home.layout === "poster";
    root.classList.toggle("dream-home-poster", isPoster);
    for (const value of ["soft", "glass", "solid"]) {
      root.classList.toggle(`dream-home-cards-${value}`, isPoster && config.home.cardStyle === value);
    }
    root.style.setProperty("--dream-art", `url("${artUrl}")`);
    root.style.setProperty("--dream-art-position", `${Math.round(focusX * 100)}% ${Math.round(focusY * 100)}%`);
    root.style.setProperty("--dream-focus-x", String(focusX));
    root.style.setProperty("--dream-focus-y", String(focusY));
    if (!palette.accent) root.style.setProperty("--dream-accent", accent);
    root.style.setProperty("--dream-accent-ink", accentInk);
    root.style.setProperty("--dream-image-luma", profile.luma.toFixed(3));
  };

  const syncHomeNote = (layout) => {
    const hero = layout?.hero;
    const content = config.content;
    const hasCopy = content.brandSubtitle || content.statusText || content.quote || content.tagline;
    if (!hero || !hasCopy || config.home.layout === "poster") {
      document.getElementById(HOME_NOTE_ID)?.remove();
      return;
    }

    let note = document.getElementById(HOME_NOTE_ID);
    if (!note || note.parentElement !== hero) {
      note?.remove();
      note = document.createElement("div");
      note.id = HOME_NOTE_ID;
      note.className = "dream-home-note";
      note.setAttribute("aria-hidden", "true");

      const eyebrow = document.createElement("span");
      eyebrow.className = "dream-home-note-eyebrow";
      const quote = document.createElement("strong");
      quote.className = "dream-home-note-quote";
      const status = document.createElement("span");
      status.className = "dream-home-note-status";
      note.append(eyebrow, quote, status);
      hero.appendChild(note);
    }

    const eyebrow = note.querySelector(".dream-home-note-eyebrow");
    const quote = note.querySelector(".dream-home-note-quote");
    const status = note.querySelector(".dream-home-note-status");
    if (eyebrow) {
      eyebrow.textContent = content.brandSubtitle;
      eyebrow.hidden = !content.brandSubtitle;
    }
    if (quote) {
      quote.textContent = content.quote || content.tagline;
      quote.hidden = !(content.quote || content.tagline);
    }
    if (status) {
      status.textContent = content.statusText;
      status.hidden = !content.statusText;
    }
  };

  const clearHomeTitleOverrides = () => {
    document.querySelectorAll(".dream-home-title-overridden").forEach((node) => {
      node.classList.remove("dream-home-title-overridden", "dream-home-title-with-project");
      node.querySelectorAll(".dream-home-title-custom, .dream-home-title-subtitle").forEach((child) => child.remove());
      delete node.dataset.dreamPosterOriginalTitle;
    });
  };

  const syncHomePosterThumbnail = (hero, enabled) => {
    let thumbnail = document.getElementById(HOME_POSTER_THUMB_ID);
    if (!hero || !enabled) {
      thumbnail?.remove();
      return;
    }

    if (!thumbnail || thumbnail.parentElement !== hero) {
      thumbnail?.remove();
      thumbnail = document.createElement("figure");
      thumbnail.id = HOME_POSTER_THUMB_ID;
      thumbnail.className = "dream-home-poster-thumb";
      thumbnail.setAttribute("aria-hidden", "true");

      const image = document.createElement("img");
      image.className = "dream-home-poster-thumb-image";
      image.alt = "";
      image.decoding = "async";
      thumbnail.appendChild(image);
      hero.appendChild(thumbnail);
    }

    const image = thumbnail.querySelector(".dream-home-poster-thumb-image");
    if (image && image.dataset.dreamArtUrl !== artUrl) {
      image.src = artUrl;
      image.dataset.dreamArtUrl = artUrl;
    }
  };

  const syncHomePoster = (layout) => {
    const hero = layout?.hero;
    const posterConfig = config.home;
    if (!hero || posterConfig.layout !== "poster") {
      document.getElementById(HOME_POSTER_ID)?.remove();
      syncHomePosterThumbnail(null, false);
      clearHomeTitleOverrides();
      return;
    }

    let poster = document.getElementById(HOME_POSTER_ID);
    if (!poster || poster.parentElement !== hero) {
      poster?.remove();
      poster = document.createElement("div");
      poster.id = HOME_POSTER_ID;
      poster.className = "dream-home-poster-copy";
      poster.setAttribute("aria-hidden", "true");

      const eyebrow = document.createElement("span");
      eyebrow.className = "dream-home-poster-eyebrow";
      const badge = document.createElement("span");
      badge.className = "dream-home-poster-badge";
      poster.append(eyebrow, badge);
      hero.appendChild(poster);
    }

    const eyebrow = poster.querySelector(".dream-home-poster-eyebrow");
    const badge = poster.querySelector(".dream-home-poster-badge");
    if (eyebrow) {
      eyebrow.textContent = posterConfig.eyebrow;
      eyebrow.hidden = !posterConfig.eyebrow;
    }
    if (badge) {
      badge.textContent = posterConfig.badge;
      badge.hidden = !posterConfig.badge;
    }
    syncHomePosterThumbnail(hero, true);

    const heading = layout?.heading;
    if (!heading || heading.querySelector("input, textarea, select")) {
      clearHomeTitleOverrides();
      return;
    }

    if (!heading.dataset.dreamPosterOriginalTitle) {
      heading.dataset.dreamPosterOriginalTitle = String(heading.textContent || "").trim();
    }
    heading.classList.add("dream-home-title-overridden");
    heading.classList.toggle("dream-home-title-with-project", Boolean(heading.querySelector("button, a")));
    let title = Array.from(heading.children).find((node) => node.classList.contains("dream-home-title-custom"));
    let subtitle = Array.from(heading.children).find((node) => node.classList.contains("dream-home-title-subtitle"));
    if (!title) {
      title = document.createElement("span");
      title.className = "dream-home-title-custom";
      title.setAttribute("aria-hidden", "true");
      heading.appendChild(title);
    }
    if (!subtitle) {
      subtitle = document.createElement("span");
      subtitle.className = "dream-home-title-subtitle";
      subtitle.setAttribute("aria-hidden", "true");
      heading.appendChild(subtitle);
    }
    title.textContent = posterConfig.title || heading.dataset.dreamPosterOriginalTitle || "";
    subtitle.textContent = posterConfig.subtitle;
    subtitle.hidden = !posterConfig.subtitle;
  };

  const ensure = () => {
    if (window.__CODEX_DREAM_SKIN_DISABLED__) return;
    const root = document.documentElement;
    if (!root || !document.body) return;

    const shellMain = document.querySelector("main.main-surface");
    const shellSidebar = document.querySelector("aside.app-shell-left-panel");
    if (!shellMain || !shellSidebar) {
      clearSkinDom();
      return;
    }

    root.classList.add("codex-dream-skin");
    applyProfile(root);

    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || root).appendChild(style);
    }
    if (style.dataset.dreamVersion !== "8") {
      style.textContent = cssText;
      style.dataset.dreamVersion = "8";
    }

    const layout = findHomeLayout();
    const home = layout?.home || null;
    for (const candidate of document.querySelectorAll('[role="main"]')) {
      candidate.classList.toggle("dream-home", candidate === home);
      candidate.classList.toggle("dream-task", candidate !== home);
    }
    syncHomeLayoutMarkers(layout);
    const utilityBars = new Set(home ? home.querySelectorAll('[class*="_homeUtilityBar_"]') : []);
    for (const candidate of document.querySelectorAll(`.${HOME_UTILITY_CLASS}`)) {
      if (!utilityBars.has(candidate)) candidate.classList.remove(HOME_UTILITY_CLASS);
    }
    for (const candidate of utilityBars) candidate.classList.add(HOME_UTILITY_CLASS);
    shellMain.classList.toggle("dream-home-shell", Boolean(home));
    syncHomeNote(layout);
    syncHomePoster(layout);

    let chrome = document.getElementById(CHROME_ID);
    if (!chrome || chrome.parentElement !== document.body) {
      chrome?.remove();
      chrome = document.createElement("div");
      chrome.id = CHROME_ID;
      chrome.setAttribute("aria-hidden", "true");
      document.body.appendChild(chrome);
    }
    chrome.classList.toggle("dream-home-shell", Boolean(home));
  };

  const cleanup = () => {
    const state = window[STATE_KEY];
    if (state?.installToken !== installToken) return false;
    window.__CODEX_DREAM_SKIN_DISABLED__ = true;
    clearSkinDom();
    state?.observer?.disconnect();
    if (state?.timer) clearInterval(state.timer);
    if (state?.scheduler?.timeout) clearTimeout(state.scheduler.timeout);
    if (state?.artUrl) URL.revokeObjectURL(state.artUrl);
    delete window[STATE_KEY];
    return true;
  };

  const scheduler = { timeout: null };
  const scheduleEnsure = () => {
    if (scheduler.timeout) clearTimeout(scheduler.timeout);
    scheduler.timeout = setTimeout(() => {
      scheduler.timeout = null;
      ensure();
    }, 180);
  };
  observer = new MutationObserver(() => {
    if (samplingNativeShell) return;
    scheduleEnsure();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-appearance", "data-color-mode"],
  });
  const timer = setInterval(ensure, 5000);
  window[STATE_KEY] = {
    ensure, cleanup, observer, timer, scheduler, artUrl, profile, config, installToken, version: "1.3.4",
  };
  ensure();
  analyzeArt().then((result) => {
    const state = window[STATE_KEY];
    if (state?.installToken !== installToken || window.__CODEX_DREAM_SKIN_DISABLED__) return;
    profile = result;
    state.profile = result;
    ensure();
  });
  return { installed: true, version: "1.3.4", adaptive: true };
})(__DREAM_CSS_JSON__, __DREAM_ART_JSON__, __DREAM_THEME_JSON__)

const DEFAULT_POLL_MS = 3000;
const DEFAULT_INITIAL_DELAY_MS = 750;

/**
 * Starts Codex through the skin launcher after Windows login, before a normal
 * Codex process exists. A process opened in the usual way does not expose the
 * CDP endpoint needed for injection, so it is deliberately left untouched:
 * the guardian must never interrupt an active session by restarting it.
 */
function createSkinGuardian({
  getStatus,
  reapply,
  onRecovered = () => {},
  onManualCodexDetected = () => {},
  onError = () => {},
  schedule = setTimeout,
  cancel = clearTimeout,
  pollMs = DEFAULT_POLL_MS,
  initialDelayMs = DEFAULT_INITIAL_DELAY_MS,
} = {}) {
  if (typeof getStatus !== "function") throw new TypeError("getStatus 必须是函数。");
  if (typeof reapply !== "function") throw new TypeError("reapply 必须是函数。");

  let timer = null;
  let stopped = true;
  let inFlight = false;
  let launchAtLoginPending = false;
  let manualCodexNotified = false;

  function scheduleNext(delay = pollMs) {
    if (stopped || timer) return;
    timer = schedule(async () => {
      timer = null;
      await runOnce();
      scheduleNext();
    }, delay);
  }

  async function runOnce() {
    if (inFlight) return { action: "busy" };
    inFlight = true;
    try {
      const status = await getStatus();
      const activeTheme = status?.activeTheme;
      if (!activeTheme || status?.paused) {
        launchAtLoginPending = false;
        return { action: "idle" };
      }

      if (status.codexRunning) {
        launchAtLoginPending = false;
        if (status.running && status.sessionVerified) {
          manualCodexNotified = false;
          return { action: "healthy" };
        }
        if (!status.sessionVerified) {
          const context = { activeTheme };
          if (!manualCodexNotified) {
            manualCodexNotified = true;
            onManualCodexDetected(context);
          }
          return { action: "manual-codex-detected", ...context };
        }
        return { action: "session-unhealthy" };
      }

      manualCodexNotified = false;
      if (!launchAtLoginPending) {
        return { action: "waiting-for-codex" };
      }

      await reapply(activeTheme.id, { restart: false });
      launchAtLoginPending = false;
      const context = {
        activeTheme,
        launchedAtLogin: true,
      };
      onRecovered(context);
      return { action: "recovered", ...context };
    } catch (error) {
      onError(error);
      return { action: "retrying", error };
    } finally {
      inFlight = false;
    }
  }

  function start({ launchAtLogin = false } = {}) {
    stopped = false;
    launchAtLoginPending ||= Boolean(launchAtLogin);
    scheduleNext(initialDelayMs);
  }

  function stop() {
    stopped = true;
    if (timer) cancel(timer);
    timer = null;
  }

  function requestLoginLaunch() {
    launchAtLoginPending = true;
    if (timer) {
      cancel(timer);
      timer = null;
    }
    if (!stopped) scheduleNext(0);
  }

  return { start, stop, runOnce, requestLoginLaunch };
}

module.exports = { createSkinGuardian, DEFAULT_POLL_MS, DEFAULT_INITIAL_DELAY_MS };

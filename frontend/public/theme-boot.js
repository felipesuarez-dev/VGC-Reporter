/*
 * Theme bootstrap. Runs as a classic script in <head>, before the app module,
 * so the stored theme is applied on the first paint.
 *
 * It lives in its own file (not inline) because the Content Security Policy
 * forbids inline scripts: `script-src 'self'`.
 */
(function () {
  try {
    var raw = localStorage.getItem("vgc-ui");
    var theme = "system";
    if (raw) {
      var parsed = JSON.parse(raw);
      theme = (parsed && parsed.state && parsed.state.theme) || "system";
    }
    if (theme === "system") {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "gengar"
        : "clefable";
    }
    document.documentElement.classList.add("theme-" + theme);
  } catch (e) {
    document.documentElement.classList.add("theme-gengar");
  }
})();

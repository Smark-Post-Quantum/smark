// runs in <head> before paint so the saved theme never flashes
(() => {
  let t = null;
  try { t = localStorage.getItem("theme"); } catch {}
  document.documentElement.dataset.theme = t || "light"; // white by default
})();

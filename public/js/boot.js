// Runs first, before the page paints. Decides what motion this visitor should get.
(function () {
  var d = document.documentElement;
  d.classList.remove("no-js");
  d.classList.add("js");
  var rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (rm) d.classList.add("rm");
  if (fine) d.classList.add("fine");
  var seen = false;
  try { seen = localStorage.getItem("jor_intro") === "1"; } catch (e) {}
  if (!seen && !rm) d.classList.add("splash-on");
  // Safety net: whatever happens later, the intro never blocks the page for long.
  setTimeout(function () { d.classList.remove("splash-on"); }, 4500);
  setTimeout(function () { if (!d.classList.contains("is-ready")) d.classList.add("reveal-all"); }, 7000);
})();

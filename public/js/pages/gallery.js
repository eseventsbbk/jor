(async () => {
  "use strict";
  const { h, $ } = Jor;
  await Jor.ready;
  const wall = $("#masonry"), empty = $("#gal-empty");

  let items;
  try {
    items = (await Jor.gallery()).map((g) => ({ file: g.image, caption: g.caption }));
    // Until photos are added to the gallery, show the photographs of the pieces.
    if (!items.length) items = (await Jor.products()).flatMap((p) => p.images.map((file) => ({ file, caption: p.name })));
  } catch { return Jor.errorNote(empty); }

  if (!items.length) {
    empty.hidden = false;
    empty.textContent = "Photographs will appear here soon.";
    return;
  }

  wall.replaceChildren(...items.map((it, i) =>
    h("button", { class: "tile rv", type: "button", "data-cursor": "view", "aria-label": `View photo ${i + 1} of ${items.length}${it.caption ? ": " + it.caption : ""}`, onclick: (e) => open(i, e.currentTarget) },
      Jor.img(it.file, it.caption || ""),
      it.caption ? h("span", { class: "tile-cap", text: it.caption }) : null)));
  Jor.motion.add(wall);

  // ---- full-screen viewer ----
  const lb = $("#lb"), img = $("#lb-img"), cap = $("#lb-cap"), num = $("#lb-count");
  let index = 0, opener = null, startX = null;

  function show(i) {
    index = (i + items.length) % items.length;
    const it = items[index];
    img.classList.remove("ready");
    img.alt = it.caption || "Jewellery photo";
    img.onload = () => img.classList.add("ready");
    img.src = Jor.photo(it.file);
    cap.textContent = it.caption || "";
    num.textContent = `${index + 1} / ${items.length}`;
    for (const n of [index + 1, index - 1]) { const p = items[(n + items.length) % items.length]; new Image().src = Jor.photo(p.file); }
  }
  function open(i, from) {
    opener = from;
    lb.inert = false;
    lb.setAttribute("aria-hidden", "false");
    lb.classList.add("open");
    Jor.motion.lock(true);
    show(i);
    $("#lb-close").focus();
  }
  function close() {
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    lb.inert = true;
    Jor.motion.lock(false);
    opener && opener.focus({ preventScroll: true });
  }
  $("#lb-close").addEventListener("click", close);
  $("#lb-prev").addEventListener("click", () => show(index - 1));
  $("#lb-next").addEventListener("click", () => show(index + 1));
  lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("lb-fig")) close(); });
  document.addEventListener("keydown", (e) => {
    if (!lb.classList.contains("open")) return;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") show(index + 1);
    else if (e.key === "ArrowLeft") show(index - 1);
    else if (e.key === "Tab") {
      const f = [...lb.querySelectorAll("button")];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  lb.addEventListener("touchstart", (e) => { startX = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", (e) => {
    if (startX == null) return;
    const dx = e.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
  });
})();

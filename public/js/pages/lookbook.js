(async () => {
  "use strict";
  const { h, $ } = Jor;
  await Jor.ready;
  const grid = $("#lb-grid"), chips = $("#lb-chips"), count = $("#lb-count"), empty = $("#lb-empty");

  let cats, prods;
  try { [cats, prods] = await Promise.all([Jor.categories(), Jor.products()]); }
  catch { return Jor.errorNote(empty); }

  if (!prods.length) {
    empty.hidden = false;
    empty.textContent = "Pieces will appear here as they are added. Message us to ask what is available.";
    return;
  }
  const names = Object.fromEntries(cats.map((c) => [c.id, c.name]));
  const occasionsOf = (p) => (p.occasion || "").split(/[,/]/).map((s) => s.trim()).filter(Boolean);
  const occasions = [...new Map(prods.flatMap(occasionsOf).map((o) => [o.toLowerCase(), o])).values()].slice(0, 8);
  const usedCats = cats.filter((c) => prods.some((p) => p.category_id === c.id));

  const state = { kind: "all", value: "", onlyAvailable: false };
  const chip = (label, pressed, onclick) => h("button", { class: "chip", type: "button", "aria-pressed": String(pressed), onclick }, h("span", { text: label }));

  function renderChips() {
    const items = [chip("All", state.kind === "all", () => { state.kind = "all"; state.value = ""; update(); })];
    for (const c of usedCats) items.push(chip(c.name, state.kind === "cat" && state.value === c.id, () => { state.kind = "cat"; state.value = c.id; update(); }));
    for (const o of occasions) items.push(chip(o, state.kind === "occ" && state.value === o.toLowerCase(), () => { state.kind = "occ"; state.value = o.toLowerCase(); update(); }));
    items.push(h("span", { class: "chip-gap", "aria-hidden": "true" }));
    items.push(chip("Available now", state.onlyAvailable, () => { state.onlyAvailable = !state.onlyAvailable; update(); }));
    chips.replaceChildren(...items);
  }

  function update() {
    renderChips();
    const shown = prods.filter((p) =>
      (state.kind === "all" || (state.kind === "cat" && p.category_id === state.value) || (state.kind === "occ" && occasionsOf(p).some((o) => o.toLowerCase() === state.value))) &&
      (!state.onlyAvailable || p.available));
    count.textContent = `${shown.length} ${shown.length === 1 ? "piece" : "pieces"}`;
    grid.replaceChildren(...shown.map((p, i) => Jor.pieceCard(p, names[p.category_id] || "", i)));
    empty.hidden = shown.length > 0;
    if (!shown.length) empty.textContent = "Nothing matches that filter. Try another, or choose All.";
    Jor.motion.add(grid);
  }
  update();
})();

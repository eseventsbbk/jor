(async () => {
  "use strict";
  const { h, $ } = Jor;
  await Jor.ready;
  const wantedId = Number(new URLSearchParams(location.search).get("c")) || 0;

  const lines = (t) => (t || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const count = (n) => (n ? `${n} ${n === 1 ? "piece" : "pieces"}` : "");

  let cats, prods;
  try {
    [cats, prods] = await Promise.all([Jor.categories(), Jor.products()]);
  } catch {
    Jor.errorNote($("#col-empty"));
    return;
  }
  const coverOf = (c) => c.image || ((prods.find((p) => p.category_id === c.id && p.images[0]) || {}).images || [])[0];
  const category = cats.find((c) => c.id === wantedId);

  if (category) {
    const inCat = prods.filter((p) => p.category_id === category.id);
    document.title = `${category.name} on rent | ${Jor.s.business_name}`;
    const canon = $('link[rel="canonical"]'); if (canon) canon.href = `${location.origin}/collections?c=${category.id}`;
    const md = $('meta[name="description"]');
    if (md) md.content = (category.description || `${category.name} available to rent for weddings and events in Barabanki.`).slice(0, 170);

    const title = $("#col-title"), text = $("#col-text");
    title.removeAttribute("data-c"); text.removeAttribute("data-c");
    title.textContent = category.name;
    text.textContent = category.description || "";
    text.hidden = !category.description;
    $("#col-crumb").replaceChildren(h("a", { href: "/collections", text: "Collections" }), document.createTextNode(" / " + category.name));

    const inc = lines(category.includes);
    const info = $("#col-info");
    info.replaceChildren(
      inc.length ? h("div", { class: "includes" }, h("h2", { class: "h3", text: Jor.s["collections.includes_label"] }), h("ul", {}, inc.map((l) => h("li", { text: l })))) : null,
      h("a", { class: "btn btn-ink", href: "/book?interest=" + encodeURIComponent(category.name) }, h("span", { text: "Enquire about this collection" }), h("i", { class: "arr", "aria-hidden": "true" })));
    info.hidden = false;

    $("#col-list-sec").hidden = true;
    $("#col-detail").hidden = false;
    if (inCat.length) $("#col-pieces").replaceChildren(...inCat.map((p, i) => Jor.pieceCard(p, "", i)));
    else $("#col-none").hidden = false;
    Jor.motion.add($("#col-detail"));
    return;
  }

  // The list of all collections.
  const empty = $("#col-empty");
  if (!cats.length) {
    empty.hidden = false;
    empty.textContent = "Collections are being put together. Message us to ask what is available.";
    return;
  }
  $("#col-list").replaceChildren(...cats.map((c, i) => {
    const inCat = prods.filter((p) => p.category_id === c.id);
    const file = coverOf(c);
    const frame = h("span", { class: "frame arch" + (file ? "" : " no-photo"), "data-cursor": "view" });
    if (file) frame.append(Jor.img(file, c.name));
    const inc = lines(c.includes);
    return h("article", { class: "col-row rv" + (i % 2 ? " flip" : "") },
      h("a", { class: "col-media", href: "/collections?c=" + c.id, "aria-label": c.name, tabindex: "-1" }, frame),
      h("div", { class: "col-copy" },
        h("h2", { class: "h2" }, h("a", { href: "/collections?c=" + c.id, text: c.name })),
        count(inCat.length) ? h("p", { class: "label dim-ink", text: count(inCat.length) }) : null,
        c.description ? h("p", { class: "body-l pl", text: c.description }) : null,
        inc.length ? h("div", { class: "includes" }, h("h3", { class: "label", text: Jor.s["collections.includes_label"] }), h("ul", {}, inc.map((l) => h("li", { text: l })))) : null,
        h("div", { class: "actions" },
          h("a", { class: "btn btn-ink", href: "/collections?c=" + c.id }, h("span", { text: "View the collection" }), h("i", { class: "arr", "aria-hidden": "true" })),
          h("a", { class: "link-arrow", href: "/book?interest=" + encodeURIComponent(c.name) }, h("span", { text: "Enquire" }), h("i", { class: "arr", "aria-hidden": "true" })))));
  }));
  Jor.motion.add($("#col-list-sec"));
})();

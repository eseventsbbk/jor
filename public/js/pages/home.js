(async () => {
  "use strict";
  const { h, $ } = Jor;
  await Jor.ready;

  try {
    const [cats, prods] = await Promise.all([Jor.categories(), Jor.products()]);
    const firstPhoto = (list, skip = 0) => (list.filter((p) => p.images[0])[skip] || {}).images?.[0];

    // Until the owner chooses photos, the hero and introduction use their own pieces.
    if (!Jor.s["home.hero_image"]) {
      const p = prods.find((x) => x.images[0]);
      if (p) Jor.setImage($('[data-img="home.hero_image"]'), p.images[0], p.name, { full: true });
    }
    if (!Jor.s["home.intro_image"]) {
      const p = prods.filter((x) => x.images[0])[1] || prods.find((x) => x.images[0]);
      if (p) Jor.setImage($('[data-img="home.intro_image"]'), p.images[0], p.name);
    }

    // Collections
    if (cats.length) {
      const rail = $("#home-cats");
      rail.replaceChildren(...cats.slice(0, 5).map((c, i) => {
        const inCat = prods.filter((p) => p.category_id === c.id);
        const file = c.image || (inCat.find((p) => p.images[0]) || {}).images?.[0];
        const frame = h("span", { class: "frame arch" + (file ? "" : " no-photo"), "data-cursor": "view" });
        if (file) frame.append(Jor.img(file, c.name));
        return h("a", { class: "cat-card rv", href: "/collections?c=" + c.id, style: `--i:${i}` },
          frame,
          h("span", { class: "cat-name", text: c.name }),
          h("span", { class: "cat-count", text: inCat.length ? `${inCat.length} ${inCat.length === 1 ? "piece" : "pieces"}` : "View collection" }));
      }));
      $("#collections-preview").hidden = false;
      Jor.motion.add($("#collections-preview"));
    }

    // Featured pieces
    if (prods.length) {
      const names = Object.fromEntries(cats.map((c) => [c.id, c.name]));
      $("#home-pieces").replaceChildren(...prods.slice(0, 6).map((p, i) => Jor.pieceCard(p, names[p.category_id] || "", i)));
      $("#featured").hidden = false;
      Jor.motion.add($("#featured"));
    }
  } catch { /* the rest of the page still works */ }

  // Client words appear only when the owner has added real ones.
  try {
    const quotes = await Jor.testimonials();
    if (quotes.length) {
      $("#quote-list").replaceChildren(...quotes.map((q) =>
        h("figure", { class: "quote rv" },
          h("blockquote", { class: "pl", text: q.quote }),
          h("figcaption", {}, h("span", { text: q.author }), q.detail ? h("span", { class: "dim", text: q.detail }) : null))));
      $("#testimonials").hidden = false;
      Jor.motion.add($("#testimonials"));
    }
  } catch { /* hidden */ }
})();

(async () => {
  "use strict";
  const { h, $ } = Jor;
  await Jor.ready;
  const id = Number(new URLSearchParams(location.search).get("id")) || 0;
  const missing = () => { $("#pc-missing").hidden = false; };
  if (!id) return missing();

  let p, cats, prods;
  try {
    const res = await Jor.sb.from("products").select("*").eq("id", id).maybeSingle();
    if (res.error) throw res.error;
    p = res.data;
    [cats, prods] = await Promise.all([Jor.categories(), Jor.products()]);
  } catch {
    return Jor.errorNote($("#pc-missing"));
  }
  if (!p) return missing();

  const cat = cats.find((c) => c.id === p.category_id);
  document.title = `${p.name} on rent | ${Jor.s.business_name}`;
  const desc = (p.description || `${p.name}, available to rent for weddings and events in Barabanki.`).slice(0, 170);
  $('meta[name="description"]').content = desc;
  $('meta[property="og:title"]').content = document.title;
  $('meta[property="og:description"]').content = desc;
  $('link[rel="canonical"]').href = `${location.origin}/piece?id=${p.id}`;
  if (p.images[0]) { const og = $('meta[property="og:image"]'); if (og) og.content = Jor.photo(p.images[0]); }

  const crumb = $("#pc-cat");
  crumb.replaceChildren(cat ? h("a", { href: "/collections?c=" + cat.id, text: cat.name }) : document.createTextNode(p.name));

  const main = h("div", { class: "pc-main arch" + (p.images[0] ? " has-img" : " no-photo") });
  if (p.images[0]) main.append(Jor.img(p.images[0], p.name, { full: true, eager: true }));
  const thumbs = p.images.length > 1 ? h("div", { class: "pc-thumbs" }, p.images.map((file, i) =>
    h("button", {
      class: "pc-thumb", type: "button", "aria-label": `Show photo ${i + 1} of ${p.images.length}`, "aria-current": String(i === 0),
      onclick: (e) => {
        main.replaceChildren(Jor.img(file, p.name, { full: true, eager: true }));
        $("#piece").querySelectorAll(".pc-thumb").forEach((t) => t.setAttribute("aria-current", "false"));
        e.currentTarget.setAttribute("aria-current", "true");
      },
    }, Jor.img(file, "")))) : null;

  const facts = [];
  if (p.material) facts.push(["Material", p.material]);
  if (p.occasion) facts.push(["Good for", p.occasion]);
  if (cat) facts.push(["Collection", cat.name]);

  const wa = Jor.wa(`Hello ${Jor.s.business_name}, I would like to ask about ${p.name}. ${location.href}`);
  $("#piece").replaceChildren(
    h("div", { class: "pc-gallery" }, main, thumbs),
    h("div", { class: "pc-info" },
      h("h1", { class: "display-s", text: p.name }),
      h("div", { class: "pc-price" },
        p.rent_price != null ? h("p", { class: "price" }, Jor.rupees(p.rent_price), h("small", { text: " " + p.price_note })) : h("p", { class: "price", text: "Ask us for the rent" }),
        p.deposit != null ? h("p", { class: "dim-ink", text: `${Jor.rupees(p.deposit)} deposit` }) : null),
      h("p", { class: "status " + (p.available ? "ok" : "out"), text: p.available ? "Available to rent" : "Out on rent right now" }),
      p.description ? h("p", { class: "body-l pl", text: p.description }) : null,
      facts.length ? h("dl", { class: "facts" }, facts.map(([k, v]) => h("div", {}, h("dt", { text: k }), h("dd", { text: v })))) : null,
      h("div", { class: "actions" },
        h("a", { class: "btn btn-ink btn-lg", href: "/book?piece=" + encodeURIComponent(p.name) }, h("span", { text: p.available ? "Enquire to book" : "Ask about other dates" }), h("i", { class: "arr", "aria-hidden": "true" })),
        wa ? h("a", { class: "btn btn-line-ink btn-lg", href: wa, target: "_blank", rel: "noopener" }, h("span", { text: "WhatsApp" })) : null)));

  const more = prods.filter((x) => x.category_id === p.category_id && x.id !== p.id).slice(0, 3);
  if (more.length) {
    $("#more-pieces").replaceChildren(...more.map((x, i) => Jor.pieceCard(x, "", i)));
    $("#more-sec").hidden = false;
  }
  Jor.motion.add($("#more-sec"));
})();

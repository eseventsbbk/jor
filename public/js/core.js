// Shared by every page: database access, the content registry, and the code
// that puts the owner's saved text, images and contact details into the page.
(() => {
  "use strict";
  const cfg = window.JOR_CONFIG;
  const schema = window.JOR_SCHEMA;
  const Jor = (window.Jor = { cfg });

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  // Text goes in with textContent only, so nothing saved in admin can inject markup.
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "class") el.className = value;
      else if (key === "text") el.textContent = value;
      else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? "" : value);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  };
  Object.assign(Jor, { $, $$, h });

  Jor.rupees = (n) => "₹" + new Intl.NumberFormat("en-IN").format(n);
  Jor.photo = (file) => `${cfg.url}/storage/v1/object/public/${cfg.bucket}/${file}`;
  Jor.thumb = (file) => Jor.photo(file.replace(/\.(jpg|png|webp)$/, "_s.$1"));

  // An <img> that prefers the small copy and falls back to the full photo.
  Jor.img = (file, alt = "", opts = {}) => {
    const img = h("img", {
      src: opts.full ? Jor.photo(file) : Jor.thumb(file),
      alt,
      decoding: "async",
      loading: opts.eager ? "eager" : "lazy",
      fetchpriority: opts.eager ? "high" : null,
    });
    if (!opts.full) img.addEventListener("error", () => { img.onerror = null; img.src = Jor.photo(file); }, { once: true });
    return img;
  };

  const sb = (Jor.sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));

  // ---- content -------------------------------------------------------
  const defaults = Object.fromEntries(schema.fields.map((f) => [f.key, f.default]));
  Jor.s = { ...defaults };
  Jor.defaults = defaults;
  Jor.offline = false;

  Jor.waNumber = () => {
    let d = String(Jor.s.whatsapp || "").replace(/\D/g, "");
    if (d.length === 10) d = "91" + d;
    return d.length >= 11 ? d : "";
  };
  Jor.wa = (text) => (Jor.waNumber() ? `https://wa.me/${Jor.waNumber()}?text=${encodeURIComponent(text)}` : "");
  const safeLink = (v) => (/^https:\/\/[^\s]+$/.test(v || "") ? v : "");

  function setText(el, value) {
    if (el.dataset.lines === "ol") {
      const lines = value.split("\n").map((l) => l.trim()).filter(Boolean);
      el.replaceChildren(...lines.map((l) => h("li", { text: l })));
    } else if (el.textContent !== value) {
      el.textContent = value;
    }
  }

  Jor.setImage = (el, file, alt = "", opts = {}) => {
    if (!file) return false;
    el.classList.remove("no-photo");
    el.classList.add("has-img");
    el.replaceChildren(Jor.img(file, alt || el.dataset.alt || "", { eager: el.hasAttribute("data-eager"), ...opts }));
    return true;
  };

  function contactItems() {
    const s = Jor.s;
    const items = [];
    items.push(["Visit", h("span", { class: "pl", text: s.address || "Barabanki, Uttar Pradesh" })]);
    if (s.hours) items.push(["Hours", h("span", { text: s.hours })]);
    if (s.phone) items.push(["Call", h("a", { href: "tel:" + s.phone.replace(/[^\d+]/g, ""), text: s.phone })]);
    if (Jor.waNumber()) items.push(["WhatsApp", h("a", { href: Jor.wa("Hello " + s.business_name), target: "_blank", rel: "noopener", text: "Start a chat" })]);
    if (s.email) items.push(["Email", h("a", { href: "mailto:" + s.email, text: s.email })]);
    return items;
  }

  function socialItems() {
    const s = Jor.s;
    const out = [];
    const ig = (s.instagram || "").replace(/^@/, "");
    if (/^[A-Za-z0-9._]{1,30}$/.test(ig)) out.push(["Instagram", "https://instagram.com/" + ig]);
    if (safeLink(s.facebook)) out.push(["Facebook", s.facebook]);
    if (safeLink(s.youtube)) out.push(["YouTube", s.youtube]);
    return out;
  }

  Jor.apply = (root = document) => {
    for (const el of $$("[data-c]", root)) {
      const v = Jor.s[el.dataset.c];
      if (v != null) setText(el, v);
    }
    for (const el of $$("[data-hide-if-empty]", root)) el.hidden = !Jor.s[el.dataset.hideIfEmpty];
    for (const el of $$("[data-img]", root)) {
      if (!Jor.setImage(el, Jor.s[el.dataset.img])) el.classList.add("no-photo");
    }
  };

  function applyShell() {
    const s = Jor.s;
    for (const el of $$("[data-contact-list]")) {
      el.replaceChildren(...contactItems().map(([k, v]) => h("li", {}, h("span", { class: "k", text: k }), v)));
    }
    for (const el of $$("[data-social]")) {
      el.replaceChildren(...socialItems().map(([name, href]) => h("li", {}, h("a", { href, target: "_blank", rel: "noopener", text: name }))));
      el.hidden = !el.children.length;
    }
    for (const el of $$("[data-year]")) el.textContent = new Date().getFullYear();

    const wa = $("#wa-float");
    if (wa && Jor.waNumber()) {
      wa.href = Jor.wa(`Hello ${s.business_name}, I would like to ask about jewellery on rent.`);
      wa.hidden = false;
    }

    // Page title and description, if the owner changed them.
    const page = document.body.dataset.page;
    const t = s[`seo.${page}.title`], d = s[`seo.${page}.description`];
    if (t && defaults[`seo.${page}.title`] !== undefined && t !== defaults[`seo.${page}.title`]) {
      document.title = t;
      const og = $('meta[property="og:title"]'); if (og) og.content = t;
    }
    if (d && defaults[`seo.${page}.description`] !== undefined && d !== defaults[`seo.${page}.description`]) {
      const m = $('meta[name="description"]'); if (m) m.content = d;
      const og = $('meta[property="og:description"]'); if (og) og.content = d;
    }

    // Business details for search engines, only from what the owner has entered.
    const ld = $("#ld-business");
    if (ld) {
      try {
        const data = JSON.parse(ld.textContent);
        data.name = s.business_name + " | Jewellery on Rent";
        if (s.phone) data.telephone = s.phone;
        if (s.email) data.email = s.email;
        if (s.address) data.address.streetAddress = s.address.replace(/\s+/g, " ");
        const same = socialItems().map(([, href]) => href);
        if (same.length) data.sameAs = same;
        ld.textContent = JSON.stringify(data);
      } catch { /* leave the static version */ }
    }
  }

  Jor.ready = (async () => {
    try {
      const { data, error } = await sb.from("settings").select("key, value");
      if (error) throw error;
      for (const row of data) if (row.value !== "" && row.key in defaults) Jor.s[row.key] = row.value;
      // Contact details have no default text, so they always follow the database.
      for (const row of data) if (row.key in defaults && defaults[row.key] === "") Jor.s[row.key] = row.value;
    } catch {
      Jor.offline = true;
    }
    Jor.apply();
    applyShell();
  })();

  // ---- catalogue data (loaded once, only on pages that ask) ------------
  const cache = {};
  const load = (name, build) => (cache[name] ||= (async () => {
    const res = await build();
    if (res.error) throw res.error;
    return res.data;
  })());

  Jor.categories = () => load("categories", () => sb.from("categories").select("*").order("sort_order").order("id"));
  Jor.products = () => load("products", () => sb.from("products").select("*")
    .order("featured", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }));
  Jor.gallery = () => load("gallery", () => sb.from("gallery_items").select("*").order("sort_order").order("id", { ascending: false }));
  Jor.testimonials = () => load("testimonials", () => sb.from("testimonials").select("*").order("sort_order").order("id"));

  Jor.errorNote = (el, retry = true) => {
    el.hidden = false;
    el.replaceChildren(
      document.createTextNode("This section did not load. Check your connection and try again. "),
      retry ? h("button", { class: "link-arrow", type: "button", onclick: () => location.reload() }, h("span", { text: "Reload" })) : null
    );
  };

  // Reusable product card used by the home page, collections and lookbook.
  Jor.pieceCard = (p, catName, i = 0) => {
    const frame = h("span", { class: "frame" + (p.images[0] ? "" : " no-photo"), "data-cursor": "view" });
    if (p.images[0]) frame.append(Jor.img(p.images[0], p.name));
    if (!p.available) frame.append(h("span", { class: "badge", text: "Out on rent" }));
    return h("a", { class: "pc rv", href: "/piece?id=" + p.id, style: `--i:${i % 6}` },
      frame,
      h("span", { class: "pc-meta" },
        h("span", { class: "pc-name", text: p.name }),
        h("span", { class: "pc-sub", text: [catName, p.rent_price != null ? `${Jor.rupees(p.rent_price)} ${p.price_note}` : ""].filter(Boolean).join("  |  ") })));
  };
})();

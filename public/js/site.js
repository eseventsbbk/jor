(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);

  // Small DOM helper. Text always goes in via textContent, so nothing typed
  // into the admin panel can inject markup.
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

  const rupees = (n) => "₹" + new Intl.NumberFormat("en-IN").format(n);
  const cfg = window.JOR_CONFIG;
  const photo = (file) => `${cfg.url}/storage/v1/object/public/${cfg.bucket}/${file}`;

  // The public site only reads, so it never stores a login.
  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const DEFAULT_SETTINGS = {
    business_name: "Jor", tagline: "", whatsapp: "", phone: "", address: "",
    hours: "", instagram: "", rental_terms: "",
  };

  async function loadCatalogue() {
    const [s, c, p] = await Promise.all([
      sb.from("settings").select("key, value"),
      sb.from("categories").select("id, name").order("sort_order").order("id"),
      sb.from("products").select("*")
        .order("featured", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }),
    ]);
    for (const res of [s, c, p]) if (res.error) throw res.error;
    return {
      settings: { ...DEFAULT_SETTINGS, ...Object.fromEntries(s.data.map((row) => [row.key, row.value])) },
      categories: c.data,
      products: p.data,
    };
  }

  const state = { data: null, category: 0, query: "", onlyAvailable: false };
  const detail = $("#detail");

  // ---- contact links -------------------------------------------------

  function whatsappUrl(text) {
    const number = state.data.settings.whatsapp;
    return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
  }

  function contactUrl(text) {
    const s = state.data.settings;
    return whatsappUrl(text) || (s.phone ? "tel:" + s.phone.replace(/[^\d+]/g, "") : null);
  }

  function contactLabel() {
    return state.data.settings.whatsapp ? "Message on WhatsApp" : "Call us";
  }

  // ---- page chrome ----------------------------------------------------

  function applySettings() {
    const s = state.data.settings;
    document.title = `${s.business_name} | Jewellery on rent`;
    $("#brand").textContent = s.business_name;
    $("#foot-brand").textContent = s.business_name;
    $("#tagline").textContent = s.tagline;
    $("#foot-note").textContent = s.tagline;
    $("#terms").textContent = s.rental_terms;

    const link = contactUrl(`Hi ${s.business_name}, I found you through your catalogue and would like to rent jewellery.`);
    for (const [id, label] of [["#top-cta", s.whatsapp ? "WhatsApp" : "Call us"], ["#hero-cta", contactLabel()]]) {
      const el = $(id);
      if (link) {
        el.href = link;
        el.textContent = label;
        el.hidden = false;
        if (link.startsWith("http")) { el.target = "_blank"; el.rel = "noopener"; }
      }
    }

    const items = [];
    if (s.address) items.push(["Visit us", h("span", { text: s.address })]);
    if (s.hours) items.push(["Open", h("span", { text: s.hours })]);
    if (s.phone) items.push(["Call", h("a", { href: "tel:" + s.phone.replace(/[^\d+]/g, ""), text: s.phone })]);
    if (s.whatsapp) items.push(["WhatsApp", h("a", { href: whatsappUrl("Hi " + s.business_name), target: "_blank", rel: "noopener", text: "Start a chat" })]);
    if (s.instagram) items.push(["Instagram", h("a", { href: "https://instagram.com/" + s.instagram, target: "_blank", rel: "noopener", text: "@" + s.instagram })]);
    const list = $("#contact-list");
    list.replaceChildren(...items.map(([k, v]) => h("li", {}, h("span", { class: "k", text: k }), v)));
    if (!items.length) list.append(h("li", {}, h("span", { text: "Contact details will appear here soon." })));
  }

  function archFrame(file, alt, extraClass) {
    const frame = h("span", { class: "arch" + (file ? "" : " empty") + (extraClass ? " " + extraClass : "") });
    if (file) frame.append(h("img", { src: photo(file), alt, loading: "lazy", decoding: "async" }));
    return frame;
  }

  function renderHero() {
    const withPhotos = state.data.products.filter((p) => p.images.length).slice(0, 3);
    const frames = [];
    for (let i = 0; i < 3; i++) frames.push(archFrame(withPhotos[i] && withPhotos[i].images[0], ""));
    $("#hero-arches").replaceChildren(...frames);
  }

  // ---- catalogue ------------------------------------------------------

  function renderChips() {
    const { categories, products } = state.data;
    const used = new Set(products.map((p) => p.category_id));
    const chips = [{ id: 0, name: "All" }, ...categories.filter((c) => used.has(c.id))];
    $("#chips").hidden = chips.length < 3;
    $("#chips").replaceChildren(...chips.map((c) =>
      h("button", {
        class: "chip", type: "button", text: c.name,
        "aria-pressed": String(state.category === c.id),
        onclick: () => { state.category = c.id; renderChips(); renderGrid(); },
      })));
  }

  function matches(p) {
    if (state.category && p.category_id !== state.category) return false;
    if (state.onlyAvailable && !p.available) return false;
    const q = state.query.trim().toLowerCase();
    if (!q) return true;
    return [p.name, p.material, p.occasion, p.description].some((t) => t.toLowerCase().includes(q));
  }

  function card(p, catName) {
    const frame = archFrame(p.images[0], p.name);
    if (!p.available) frame.append(h("span", { class: "badge", text: "Out on rent" }));
    return h("a", { class: "card" + (p.available ? "" : " rented"), href: "#p" + p.id },
      frame,
      h("h3", { class: "card-name", text: p.name }),
      h("p", { class: "card-cat", text: catName }),
      p.rent_price != null
        ? h("p", { class: "card-price" }, rupees(p.rent_price) + " ", h("span", { text: p.price_note }))
        : h("p", { class: "card-price", text: "Ask for the rent" }));
  }

  function renderGrid() {
    const { products, categories } = state.data;
    const names = Object.fromEntries(categories.map((c) => [c.id, c.name]));
    const shown = products.filter(matches);
    const grid = $("#grid");
    const empty = $("#empty");
    grid.replaceChildren(...shown.map((p) => card(p, names[p.category_id] || "")));
    $("#count").textContent = products.length
      ? `${shown.length} ${shown.length === 1 ? "piece" : "pieces"}`
      : "";
    empty.hidden = shown.length > 0;
    if (shown.length) return;
    if (!products.length) {
      empty.replaceChildren(
        h("h3", { text: "The catalogue is being put together" }),
        h("p", { text: "New pieces are added every week. Message us and we can tell you what is available now." }));
    } else {
      empty.replaceChildren(
        h("h3", { text: "Nothing matches that" }),
        h("p", { text: "Try a different word, or clear the filters to see everything." }),
        h("button", { class: "btn btn-ghost", type: "button", text: "Clear filters", onclick: clearFilters }));
    }
  }

  function clearFilters() {
    state.category = 0; state.query = ""; state.onlyAvailable = false;
    $("#search").value = ""; $("#only-available").checked = false;
    renderChips(); renderGrid();
  }

  // ---- product dialog -------------------------------------------------

  function openProduct(id) {
    const p = state.data.products.find((x) => x.id === id);
    if (!p) return;
    const s = state.data.settings;
    const cat = (state.data.categories.find((c) => c.id === p.category_id) || {}).name || "";
    const link = `${location.origin}/#p${p.id}`;
    const ask = p.available
      ? `Hi ${s.business_name}, I would like to rent ${p.name}. ${link}`
      : `Hi ${s.business_name}, ${p.name} is out on rent. Is it free on other dates? ${link}`;

    const main = archFrame(p.images[0], p.name);
    const thumbs = p.images.length > 1 ? h("div", { class: "thumbs" }, p.images.map((file, i) =>
      h("button", {
        class: "thumb", type: "button", "aria-label": `Show photo ${i + 1} of ${p.images.length}`,
        "aria-current": String(i === 0),
        onclick: (e) => {
          const img = main.querySelector("img");
          img.src = photo(file);
          $(".thumbs", detail).querySelectorAll(".thumb").forEach((t) => t.setAttribute("aria-current", "false"));
          e.currentTarget.setAttribute("aria-current", "true");
        },
      }, h("img", { src: photo(file), alt: "" })))) : null;

    const facts = [];
    if (p.material) facts.push(["Material", p.material]);
    if (p.occasion) facts.push(["Good for", p.occasion]);

    const url = contactUrl(ask);
    const info = h("div", { class: "info" },
      h("h2", { text: p.name }),
      h("p", { class: "cat", text: cat }),
      h("div", { class: "price-block" },
        p.rent_price != null
          ? h("p", { class: "price" }, rupees(p.rent_price), h("small", { text: p.price_note }))
          : h("p", { class: "price", text: "Ask for the rent" }),
        p.deposit != null ? h("p", { class: "deposit", text: `${rupees(p.deposit)} refundable deposit` }) : null),
      h("p", { class: "status " + (p.available ? "ok" : "out"), text: p.available ? "Available to rent" : "Out on rent right now" }),
      p.description ? h("p", { class: "desc", text: p.description }) : null,
      facts.length ? h("dl", { class: "facts" }, facts.map(([k, v]) => h("div", {}, h("dt", { text: k }), h("dd", { text: v })))) : null,
      url ? h("a", {
        class: "btn btn-primary", href: url,
        target: url.startsWith("http") ? "_blank" : null, rel: "noopener",
        text: p.available ? contactLabel() : "Ask about other dates",
      }) : null);

    detail.replaceChildren(h("div", { class: "detail-scroll" },
      h("button", { class: "detail-close", type: "button", "aria-label": "Close", text: "×", onclick: () => detail.close() }),
      h("div", { class: "detail-grid" }, h("div", { class: "gallery" }, main, thumbs), info)));
    detail.setAttribute("aria-label", p.name);
    if (!detail.open) detail.showModal();
  }

  function syncFromHash() {
    const match = /^#p(\d+)$/.exec(location.hash);
    if (match && state.data) openProduct(Number(match[1]));
    else if (detail.open) detail.close();
  }

  detail.addEventListener("click", (e) => { if (e.target === detail) detail.close(); });
  detail.addEventListener("close", () => {
    if (/^#p\d+$/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
  });
  window.addEventListener("hashchange", syncFromHash);

  // ---- start ----------------------------------------------------------

  $("#search").addEventListener("input", (e) => { state.query = e.target.value; renderGrid(); });
  $("#only-available").addEventListener("change", (e) => { state.onlyAvailable = e.target.checked; renderGrid(); });

  loadCatalogue()
    .then((data) => {
      state.data = data;
      applySettings();
      renderHero();
      renderChips();
      renderGrid();
      syncFromHash();
    })
    .catch(() => {
      $("#count").textContent = "";
      const empty = $("#empty");
      empty.hidden = false;
      empty.replaceChildren(
        h("h3", { text: "The catalogue did not load" }),
        h("p", { text: "Check your connection and try again." }),
        h("button", { class: "btn btn-primary", type: "button", text: "Try again", onclick: () => location.reload() }));
    });
})();

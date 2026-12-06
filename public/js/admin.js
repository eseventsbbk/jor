(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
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

  const cfg = window.JOR_CONFIG;
  const SCHEMA = window.JOR_SCHEMA;
  const BUCKET = cfg.bucket;
  const MAX_PHOTOS = 8;
  const rupees = (n) => "₹" + new Intl.NumberFormat("en-IN").format(n);
  const photoUrl = (file) => `${cfg.url}/storage/v1/object/public/${BUCKET}/${file}`;
  const smallName = (file) => file.replace(/\.(jpg|png|webp)$/, "_s.$1");
  const thumbUrl = (file) => photoUrl(smallName(file));
  const state = { data: null, email: "", filterCategory: "", query: "", enquiryFilter: "all", group: "shop" };

  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  // thumbnail with fallback to the full photo (older uploads have no small copy)
  const thumbImg = (file, alt = "") => {
    const img = h("img", { src: thumbUrl(file), alt, loading: "lazy" });
    img.addEventListener("error", () => { img.onerror = null; img.src = photoUrl(file); }, { once: true });
    return img;
  };

  // ---- talking to Supabase ---------------------------------------------

  function friendly(error, fallback) {
    const code = error && error.code;
    const msg = (error && error.message) || "";
    if (code === "PGRST303" || /jwt expired/i.test(msg)) return "Your session has ended. Log in again.";
    if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "This login is not allowed to make changes. Log in again, or ask the site owner to add your email.";
    if (code === "23505") return "That name is already used. Pick a different one.";
    if (code === "23503") return "This is still in use, so it can't be removed yet.";
    if (code === "23514") return "One of the values is not allowed. Check the text lengths, prices and photos.";
    if (code === "PGRST116") return "That item was not found. It may have been deleted. Reload the page.";
    if (/failed to fetch|networkerror|load failed/i.test(msg) || (error && error.name === "TypeError")) return "Could not reach the server. Check your connection and try again.";
    return fallback || "Something went wrong. Try again.";
  }

  async function run(call, fallback) {
    let res;
    try { res = await call; } catch (e) { throw new Error(friendly(e, fallback)); }
    if (res.error) {
      if (res.error.code === "PGRST303" || /jwt expired/i.test(res.error.message || "")) showLogin();
      throw new Error(friendly(res.error, fallback));
    }
    return res.data;
  }

  const storage = () => sb.storage.from(BUCKET);

  async function removePhotos(names) {
    const all = [...new Set(names.filter(Boolean).flatMap((n) => [n, smallName(n)]))];
    if (!all.length) return;
    try { await storage().remove(all); } catch { /* a leftover file is harmless */ }
  }

  function randomName(ext) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") + "." + ext;
  }

  // Resize and convert in the browser: a 1600px copy for full views, a 640px copy for lists.
  async function renderCopy(bmp, max) {
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.84));
    if (!blob || blob.type !== "image/webp") blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
    return blob;
  }

  async function uploadPhoto(file) {
    if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not a photo.`);
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error(`${file.name} could not be read. Save it as a JPG or PNG and try again.`); }
    const full = await renderCopy(bmp, 1600);
    const small = await renderCopy(bmp, 640);
    if (!full) throw new Error(`${file.name} could not be processed. Try a different photo.`);
    const ext = full.type === "image/webp" ? "webp" : "jpg";
    const name = randomName(ext);
    const up = await storage().upload(name, full, { contentType: full.type, cacheControl: "31536000", upsert: false });
    if (up.error) {
      const msg = up.error.message || "";
      if (/maximum allowed size|too large|payload/i.test(msg)) throw new Error("That photo is too large. The limit is 5 MB.");
      throw new Error(friendly(up.error, "The photo did not upload. Try again."));
    }
    if (small) await storage().upload(smallName(name), small, { contentType: small.type, cacheControl: "31536000", upsert: false }).catch(() => {});
    return name;
  }

  // ---- small UI helpers ------------------------------------------------

  let toastTimer;
  function toast(message, isError = false) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.toggle("error", isError);
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), isError ? 6000 : 2800);
  }

  function showError(id, message) {
    const el = $(id);
    el.textContent = message || "";
    el.hidden = !message;
  }

  function confirmDialog(title, text, okLabel) {
    const dlg = $("#confirm");
    $("#cf-title").textContent = title;
    $("#cf-text").textContent = text;
    $("#cf-ok").textContent = okLabel;
    dlg.returnValue = "";
    return new Promise((resolve) => {
      dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok"), { once: true });
      dlg.showModal();
    });
  }

  // A one-photo picker. get() returns the chosen file name or "".
  function imageField(current, { onUploaded } = {}) {
    let value = current || "";
    const thumb = h("div", { class: "thumb" });
    const status = h("span", { class: "note" });
    const input = h("input", { type: "file", accept: "image/*", id: "if-" + Math.random().toString(36).slice(2) });
    const label = h("label", { class: "btn btn-ghost btn-small", for: input.id, text: "" });
    const remove = h("button", { class: "link-btn danger", type: "button", text: "Remove photo" });
    const paint = () => {
      thumb.replaceChildren(value ? thumbImg(value) : document.createTextNode("No photo"));
      label.textContent = value ? "Change photo" : "Choose a photo";
      remove.hidden = !value;
    };
    input.addEventListener("change", async () => {
      const f = input.files[0];
      input.value = "";
      if (!f) return;
      status.textContent = "Uploading...";
      try { value = await uploadPhoto(f); onUploaded && onUploaded(value); status.textContent = ""; }
      catch (err) { status.textContent = err.message; }
      paint();
    });
    remove.addEventListener("click", () => { value = ""; paint(); });
    paint();
    return { el: h("div", { class: "imgfield" }, thumb, h("div", { class: "btns" }, input, label, remove, status)), get: () => value };
  }

  // ---- log in / out ----------------------------------------------------

  function showLogin() {
    $("#app").hidden = true;
    $("#login").hidden = false;
    $("#login-password").value = "";
    (state.email ? $("#login-password") : $("#login-email")).focus();
  }

  function loginMessage(error) {
    if (error.status === 429 || error.code === "over_request_rate_limit") return "Too many attempts. Wait a few minutes and try again.";
    if (error.code === "email_not_confirmed") return "This email has not been confirmed yet. Confirm it in Supabase.";
    if (error.code === "invalid_credentials" || /invalid login/i.test(error.message || "")) return "That email or password is not right.";
    return friendly(error, "Could not log in. Try again.");
  }

  async function enter() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showLogin(); return; }
    const { data, error } = await sb.rpc("is_admin");
    if (error || data !== true) {
      await sb.auth.signOut();
      state.email = "";
      showLogin();
      throw new Error(error ? friendly(error) : "This login is not set up as an admin. Ask the site owner to add your email.");
    }
    state.email = session.user.email || "";
    $("#login").hidden = true;
    $("#app").hidden = false;
    await load();
  }

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#login-error", "");
    const button = $("#login-form button[type=submit]");
    button.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-password").value });
      if (error) throw new Error(loginMessage(error));
      await enter();
    } catch (err) {
      showError("#login-error", err.message);
    } finally {
      button.disabled = false;
    }
  });

  $("#logout").addEventListener("click", async () => {
    await sb.auth.signOut().catch(() => {});
    state.email = "";
    showLogin();
  });

  // ---- tabs ------------------------------------------------------------

  const tabNames = ["enquiries", "products", "categories", "gallery", "quotes", "content", "account"];
  function selectTab(name, focus) {
    for (const t of tabNames) {
      const btn = $("#tab-btn-" + t);
      btn.setAttribute("aria-selected", String(t === name));
      btn.tabIndex = t === name ? 0 : -1;
      $("#panel-" + t).hidden = t !== name;
      if (focus && t === name) btn.focus();
    }
  }
  tabNames.forEach((t, i) => {
    $("#tab-btn-" + t).addEventListener("click", () => selectTab(t));
    $("#tab-btn-" + t).addEventListener("keydown", (e) => {
      const n = tabNames.length;
      if (e.key === "ArrowRight") selectTab(tabNames[(i + 1) % n], true);
      if (e.key === "ArrowLeft") selectTab(tabNames[(i + n - 1) % n], true);
    });
  });

  // ---- load + render ---------------------------------------------------

  async function load() {
    const [settings, categories, products, gallery, quotes, enquiries] = await Promise.all([
      run(sb.from("settings").select("key, value"), "Could not load the website text."),
      run(sb.from("categories").select("*").order("sort_order").order("id"), "Could not load the collections."),
      run(sb.from("products").select("*").order("featured", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }), "Could not load the products."),
      run(sb.from("gallery_items").select("*").order("sort_order").order("id", { ascending: false }), "Could not load the gallery."),
      run(sb.from("testimonials").select("*").order("sort_order").order("id"), "Could not load the testimonials."),
      run(sb.from("inquiries").select("*").order("created_at", { ascending: false }).limit(300), "Could not load the enquiries."),
    ]);
    state.data = {
      settings: Object.fromEntries(settings.map((row) => [row.key, row.value])),
      categories, products, gallery, quotes, enquiries,
    };
    renderEnquiries();
    renderProducts();
    renderCategories();
    renderGallery();
    renderQuotes();
    renderContent();
  }

  const catName = (id) => (state.data.categories.find((c) => c.id === id) || {}).name || "No collection";
  const reload = async (msg) => { await load(); if (msg) toast(msg); };
  const fail = (err) => toast(err.message, true);

  const emptyBox = (id, title, text, button) => {
    const el = $(id);
    el.hidden = false;
    el.replaceChildren(h("h3", { text: title }), h("p", { text }), button || null);
  };

  // ---- enquiries -------------------------------------------------------

  const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["confirmed", "Confirmed"], ["closed", "Closed"]];
  const waDigits = (p) => { let d = String(p).replace(/\D/g, ""); if (d.length === 10) d = "91" + d; return d; };

  function renderEnquiries() {
    const all = state.data.enquiries;
    const fresh = all.filter((e) => e.status === "new").length;
    const pill = $("#new-count");
    pill.hidden = !fresh;
    pill.textContent = fresh;

    $("#e-filter").replaceChildren(...[["all", "All"], ...STATUSES].map(([key, label]) =>
      h("button", { class: "chip", type: "button", text: label + (key === "all" ? ` (${all.length})` : ` (${all.filter((e) => e.status === key).length})`), "aria-pressed": String(state.enquiryFilter === key), onclick: () => { state.enquiryFilter = key; renderEnquiries(); } })));

    const shown = all.filter((e) => state.enquiryFilter === "all" || e.status === state.enquiryFilter);
    $("#e-list").replaceChildren(...shown.map(enquiryRow));
    const empty = $("#e-empty");
    empty.hidden = shown.length > 0;
    if (!shown.length) {
      empty.replaceChildren(h("h3", { text: all.length ? "Nothing with this status" : "No enquiries yet" }),
        h("p", { text: all.length ? "Choose another filter." : "When someone sends the Book or Contact form on your website, it appears here." }));
    }
  }

  function enquiryRow(e) {
    const rows = [];
    const add = (k, v) => v && rows.push(h("dt", { text: k }), v instanceof Node ? h("dd", {}, v) : h("dd", { text: v }));
    add("Phone", h("a", { href: "tel:" + e.phone.replace(/[^\d+]/g, ""), text: e.phone }));
    add("WhatsApp", h("a", { href: `https://wa.me/${waDigits(e.phone)}`, target: "_blank", rel: "noopener", text: "Message on WhatsApp" }));
    add("Email", e.email ? h("a", { href: "mailto:" + e.email, text: e.email }) : "");
    add("Occasion", e.occasion);
    const when = [e.event_date, e.event_end_date].filter(Boolean).map((d) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { dateStyle: "medium" }));
    add("Date", when.join(" to "));
    add("Location", e.location);
    add("Interested in", e.interest);
    add("Budget", e.budget);
    add("Message", e.message);

    const sel = h("select", { class: "status-sel", "aria-label": `Status of the enquiry from ${e.name}` }, STATUSES.map(([v, l]) => h("option", { value: v, text: l })));
    sel.value = e.status;
    sel.addEventListener("change", async () => {
      try {
        await run(sb.from("inquiries").update({ status: sel.value }).eq("id", e.id).select("id").single(), "Could not update the status.");
        e.status = sel.value;
        renderEnquiries();
      } catch (err) { sel.value = e.status; fail(err); }
    });

    return h("li", { class: "row" + (e.status === "new" ? " is-new" : "") },
      h("div", { class: "enq-head" },
        h("p", { class: "row-title" }, e.name, h("span", { class: "enq-kind", text: e.kind === "booking" ? "Booking" : "Message" })),
        h("span", { class: "enq-time", text: new Date(e.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) })),
      h("dl", { class: "enq-grid" }, rows),
      h("div", { class: "row-actions" },
        h("label", { class: "check" }, h("span", { text: "Status" }), sel),
        h("button", { class: "link-btn danger", type: "button", text: "Delete", "aria-label": `Delete the enquiry from ${e.name}`, onclick: async () => {
          if (!(await confirmDialog("Delete this enquiry?", `The enquiry from ${e.name} is removed for good.`, "Delete enquiry"))) return;
          try { await run(sb.from("inquiries").delete().eq("id", e.id).select("id").single(), "Could not delete the enquiry."); await reload("Enquiry deleted"); } catch (err) { fail(err); }
        } })));
  }

  // ---- products --------------------------------------------------------

  function renderProducts() {
    const { products, categories } = state.data;
    const select = $("#p-category");
    select.replaceChildren(h("option", { value: "", text: "All collections" }), ...categories.map((c) => h("option", { value: String(c.id), text: c.name })));
    select.value = state.filterCategory;

    const q = state.query.trim().toLowerCase();
    const shown = products.filter((p) => (!state.filterCategory || String(p.category_id) === state.filterCategory) && (!q || p.name.toLowerCase().includes(q)));
    $("#p-count").textContent = products.length ? `${shown.length} of ${products.length} ${products.length === 1 ? "product" : "products"}` : "";
    $("#p-list").replaceChildren(...shown.map(productRow));

    const empty = $("#p-empty");
    empty.hidden = shown.length > 0;
    if (shown.length) return;
    empty.replaceChildren();
    if (!categories.length) emptyBox("#p-empty", "Start with a collection", "Every product belongs to a collection, such as Bridal sets or Bangles. Add your first one, then come back to add products.", h("button", { class: "btn btn-primary", type: "button", text: "Add a collection", onclick: () => { selectTab("categories"); $("#cat-name").focus(); } }));
    else if (!products.length) emptyBox("#p-empty", "No products yet", "Add your first piece with a photo and a short description. It shows on the website straight away.", h("button", { class: "btn btn-primary", type: "button", text: "Add a product", onclick: () => openProduct(null) }));
    else emptyBox("#p-empty", "No products match", "Try a different name or collection.");
  }

  function productRow(p) {
    const price = p.rent_price != null ? `${rupees(p.rent_price)} ${p.price_note}` : "No rent shown";
    const box = h("input", { type: "checkbox" });
    box.checked = p.available;
    box.addEventListener("change", async () => {
      try {
        await run(sb.from("products").update({ available: box.checked }).eq("id", p.id).select("id").single(), "Could not update the product.");
        p.available = box.checked;
        toast(box.checked ? `${p.name} is available again` : `${p.name} is marked out on rent`);
      } catch (err) { box.checked = !box.checked; fail(err); }
    });
    return h("li", { class: "row" },
      h("div", { class: "thumb-cell" }, p.images[0] ? thumbImg(p.images[0]) : null),
      h("div", { class: "row-main" },
        h("p", { class: "row-title", text: p.name }),
        h("p", { class: "row-sub", text: `${catName(p.category_id)}, ${price}${p.featured ? ", shown first" : ""}` })),
      h("div", { class: "row-actions" },
        h("label", { class: "check" }, box, h("span", { text: "Available" })),
        h("button", { class: "link-btn", type: "button", text: "Edit", "aria-label": `Edit ${p.name}`, onclick: () => openProduct(p) }),
        h("button", { class: "link-btn danger", type: "button", text: "Delete", "aria-label": `Delete ${p.name}`, onclick: () => deleteProduct(p) })));
  }

  $("#p-search").addEventListener("input", (e) => { state.query = e.target.value; renderProducts(); });
  $("#p-category").addEventListener("change", (e) => { state.filterCategory = e.target.value; renderProducts(); });
  $("#add-product").addEventListener("click", () => openProduct(null));

  async function deleteProduct(p) {
    if (!(await confirmDialog(`Delete ${p.name}?`, "It disappears from the website and its photos are removed. This cannot be undone.", "Delete product"))) return;
    try {
      await run(sb.from("products").delete().eq("id", p.id).select("id").single(), "Could not delete the product.");
      await removePhotos(p.images);
      await reload("Product deleted");
    } catch (err) { fail(err); }
  }

  // ---- product form ----------------------------------------------------

  const form = $("#product-form");
  const dialog = $("#product-dialog");
  let editingId = null, photos = [], originalImages = [], uploadedThisTime = new Set(), saved = false;

  function openProduct(p) {
    if (!state.data.categories.length) { selectTab("categories"); toast("Add a collection first. Products need one.", true); $("#cat-name").focus(); return; }
    editingId = p ? p.id : null;
    saved = false;
    originalImages = p ? [...p.images] : [];
    uploadedThisTime = new Set();
    $("#pd-title").textContent = p ? "Edit product" : "Add a product";
    showError("#pd-error", "");
    form.reset();
    form.category_id.replaceChildren(...(p ? [] : [h("option", { value: "", text: "Choose a collection" })]), ...state.data.categories.map((c) => h("option", { value: String(c.id), text: c.name })));
    if (p) {
      form.name.value = p.name;
      form.category_id.value = String(p.category_id);
      form.rent_price.value = p.rent_price ?? "";
      form.price_note.value = p.price_note;
      form.deposit.value = p.deposit ?? "";
      form.description.value = p.description;
      form.material.value = p.material;
      form.occasion.value = p.occasion;
      form.available.checked = p.available;
      form.featured.checked = p.featured;
    } else { form.price_note.value = "per day"; form.available.checked = true; }
    photos = p ? p.images.map((file) => ({ file, busy: false })) : [];
    renderPhotos();
    dialog.showModal();
  }

  dialog.addEventListener("close", () => { if (!saved) removePhotos([...uploadedThisTime]); });

  function renderPhotos() {
    $("#photo-list").replaceChildren(...photos.map((ph, i) => {
      const frame = h("div", { class: "frame" + (ph.busy ? " busy" : "") }, ph.file ? thumbImg(ph.file, `Photo ${i + 1}`) : null, i === 0 && !ph.busy ? h("span", { class: "tag", text: "Cover" }) : null);
      const acts = h("div", { class: "acts" });
      if (!ph.busy) {
        if (i > 0) acts.append(h("button", { class: "link-btn", type: "button", text: "Make cover", onclick: () => { photos.unshift(photos.splice(i, 1)[0]); renderPhotos(); } }));
        acts.append(h("button", { class: "link-btn danger", type: "button", text: "Remove", "aria-label": `Remove photo ${i + 1}`, onclick: () => { photos.splice(i, 1); renderPhotos(); } }));
      }
      return h("li", { class: "photo" }, frame, acts);
    }));
    $("#drop").hidden = photos.length >= MAX_PHOTOS;
  }

  async function addPhotos(fileList) {
    showError("#pd-error", "");
    const files = [...fileList].slice(0, MAX_PHOTOS - photos.length);
    if (fileList.length > files.length) showError("#pd-error", `Only ${MAX_PHOTOS} photos fit on one product. The extra ones were skipped.`);
    await Promise.all(files.map(async (file) => {
      const slot = { file: null, busy: true };
      photos.push(slot);
      renderPhotos();
      try { slot.file = await uploadPhoto(file); uploadedThisTime.add(slot.file); slot.busy = false; }
      catch (err) { photos.splice(photos.indexOf(slot), 1); showError("#pd-error", err.message); }
      renderPhotos();
    }));
  }

  $("#photo-input").addEventListener("change", (e) => { addPhotos(e.target.files); e.target.value = ""; });
  const dropArea = (el, handler) => {
    el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("over"); });
    el.addEventListener("dragleave", () => el.classList.remove("over"));
    el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("over"); handler(e.dataTransfer.files); });
  };
  dropArea($("#drop"), addPhotos);

  function money(value, label) {
    const cleaned = String(value).replace(/[^\d.]/g, "");
    if (!cleaned) return null;
    const n = Math.round(parseFloat(cleaned));
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label} must be a number between 0 and 10,000,000.`);
    return n;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#pd-error", "");
    if (photos.some((p) => p.busy)) return showError("#pd-error", "Wait for the photos to finish uploading, then save.");
    if (!form.name.value.trim()) { form.name.focus(); return showError("#pd-error", "Give the product a name."); }
    if (!form.category_id.value) { form.category_id.focus(); return showError("#pd-error", "Choose a collection."); }
    let body;
    try {
      body = {
        name: form.name.value.trim(), category_id: Number(form.category_id.value),
        rent_price: money(form.rent_price.value, "Rent"), price_note: form.price_note.value.trim() || "per day",
        deposit: money(form.deposit.value, "Deposit"), description: form.description.value.trim(),
        material: form.material.value.trim(), occasion: form.occasion.value.trim(),
        available: form.available.checked, featured: form.featured.checked, images: photos.map((p) => p.file),
      };
    } catch (err) { return showError("#pd-error", err.message); }
    const save = $("#pd-save");
    save.disabled = true;
    try {
      const query = editingId ? sb.from("products").update(body).eq("id", editingId).select("id").single() : sb.from("products").insert(body).select("id").single();
      await run(query, "Could not save the product.");
      saved = true;
      const keep = new Set(body.images);
      await removePhotos([...new Set([...originalImages, ...uploadedThisTime])].filter((f) => !keep.has(f)));
      dialog.close();
      await reload(editingId ? "Product saved" : "Product added");
    } catch (err) { showError("#pd-error", err.message); }
    finally { save.disabled = false; }
  });
  $("#pd-close").addEventListener("click", () => dialog.close());
  $("#pd-cancel").addEventListener("click", () => dialog.close());

  // ---- collections -----------------------------------------------------

  function categoryName(value) {
    const name = value.trim();
    if (!name) throw new Error("Give the collection a name.");
    if (name.length > 40) throw new Error("Keep the collection name under 40 characters.");
    return name;
  }
  const nameTaken = (err, name) => (err.message === friendly({ code: "23505" }) ? new Error(`You already have a collection called ${name}.`) : err);

  function renderCategories() {
    const { categories, products } = state.data;
    $("#c-list").replaceChildren(...categories.map((c, i) => {
      const count = products.filter((p) => p.category_id === c.id).length;
      const move = (delta) => async () => {
        const ids = categories.map((x) => x.id);
        ids.splice(i + delta, 0, ids.splice(i, 1)[0]);
        try {
          await Promise.all(ids.map((id, pos) => run(sb.from("categories").update({ sort_order: pos + 1 }).eq("id", id).select("id").single(), "Could not reorder the collections.")));
          await reload();
        } catch (err) { fail(err); }
      };
      return h("li", { class: "row" },
        h("div", { class: "thumb-cell" }, c.image ? thumbImg(c.image) : null),
        h("div", { class: "row-main" },
          h("p", { class: "row-title", text: c.name }),
          h("p", { class: "row-sub", text: `${count ? `${count} ${count === 1 ? "product" : "products"}` : "No products yet"}${c.description ? "" : ", no description yet"}` })),
        h("div", { class: "row-actions" },
          h("button", { class: "link-btn", type: "button", text: "Edit details", "aria-label": `Edit details of ${c.name}`, onclick: () => openCategory(c) }),
          h("button", { class: "link-btn", type: "button", text: "Up", "aria-label": `Move ${c.name} up`, disabled: i === 0, onclick: move(-1) }),
          h("button", { class: "link-btn", type: "button", text: "Down", "aria-label": `Move ${c.name} down`, disabled: i === categories.length - 1, onclick: move(1) }),
          h("button", { class: "link-btn danger", type: "button", text: "Delete", "aria-label": `Delete ${c.name}`, disabled: count > 0, title: count ? "Move or delete its products first" : null, onclick: async () => {
            if (!(await confirmDialog(`Delete ${c.name}?`, "The collection is removed from the website.", "Delete collection"))) return;
            try { await run(sb.from("categories").delete().eq("id", c.id).select("id").single(), "Could not delete the collection."); await removePhotos([c.image]); await reload("Collection deleted"); } catch (err) { fail(err); }
          } })));
    }));
  }

  $("#cat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const name = categoryName($("#cat-name").value);
      const next = Math.max(0, ...state.data.categories.map((c) => c.sort_order ?? 0)) + 1;
      await run(sb.from("categories").insert({ name, sort_order: next }).select("id").single(), "Could not add the collection.").catch((err) => { throw nameTaken(err, name); });
      $("#cat-name").value = "";
      await reload("Collection added");
      $("#cat-name").focus();
    } catch (err) { fail(err); }
  });

  // collection details dialog
  const cdDialog = $("#cat-dialog"), cdForm = $("#cat-edit-form");
  let cdCategory = null, cdImage = null, cdSaved = false, cdUploaded = new Set();
  function openCategory(c) {
    cdCategory = c; cdSaved = false; cdUploaded = new Set();
    showError("#cd-error", "");
    cdForm.name.value = c.name;
    cdForm.description.value = c.description || "";
    cdForm.includes.value = c.includes || "";
    cdImage = imageField(c.image, { onUploaded: (f) => cdUploaded.add(f) });
    $("#cd-image").replaceChildren(cdImage.el);
    cdDialog.showModal();
  }
  cdDialog.addEventListener("close", () => { if (!cdSaved) removePhotos([...cdUploaded]); });
  $("#cd-close").addEventListener("click", () => cdDialog.close());
  $("#cd-cancel").addEventListener("click", () => cdDialog.close());
  cdForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#cd-error", "");
    const save = $("#cd-save");
    save.disabled = true;
    try {
      const name = categoryName(cdForm.name.value);
      const image = cdImage.get();
      await run(sb.from("categories").update({ name, description: cdForm.description.value.trim(), includes: cdForm.includes.value.trim(), image }).eq("id", cdCategory.id).select("id").single(), "Could not save the collection.")
        .catch((err) => { throw nameTaken(err, name); });
      cdSaved = true;
      await removePhotos([...new Set([cdCategory.image, ...cdUploaded])].filter((f) => f && f !== image));
      cdDialog.close();
      await reload("Collection saved");
    } catch (err) { showError("#cd-error", err.message); }
    finally { save.disabled = false; }
  });

  // ---- gallery ---------------------------------------------------------

  function renderGallery() {
    const items = state.data.gallery;
    $("#g-list").replaceChildren(...items.map((g, i) => {
      const cap = h("input", { value: g.caption, maxlength: "120", placeholder: "Caption (optional)", "aria-label": `Caption for photo ${i + 1}` });
      cap.addEventListener("change", async () => {
        try { await run(sb.from("gallery_items").update({ caption: cap.value.trim() }).eq("id", g.id).select("id").single(), "Could not save the caption."); g.caption = cap.value.trim(); toast("Caption saved"); }
        catch (err) { cap.value = g.caption; fail(err); }
      });
      const move = (delta) => async () => {
        const ids = items.map((x) => x.id);
        ids.splice(i + delta, 0, ids.splice(i, 1)[0]);
        try { await Promise.all(ids.map((id, pos) => run(sb.from("gallery_items").update({ sort_order: pos + 1 }).eq("id", id).select("id").single(), "Could not reorder the photos."))); await reload(); } catch (err) { fail(err); }
      };
      return h("li", { class: "gal-item" }, thumbImg(g.image, g.caption), cap,
        h("div", { class: "acts" },
          h("button", { class: "link-btn", type: "button", text: "Earlier", disabled: i === 0, "aria-label": `Move photo ${i + 1} earlier`, onclick: move(-1) }),
          h("button", { class: "link-btn", type: "button", text: "Later", disabled: i === items.length - 1, "aria-label": `Move photo ${i + 1} later`, onclick: move(1) }),
          h("button", { class: "link-btn danger", type: "button", text: "Delete", "aria-label": `Delete photo ${i + 1}`, onclick: async () => {
            if (!(await confirmDialog("Delete this photo?", "It is removed from the Gallery page.", "Delete photo"))) return;
            try { await run(sb.from("gallery_items").delete().eq("id", g.id).select("id").single(), "Could not delete the photo."); await removePhotos([g.image]); await reload("Photo deleted"); } catch (err) { fail(err); }
          } })));
    }));
    const empty = $("#g-empty");
    empty.hidden = items.length > 0;
    if (!items.length) empty.replaceChildren(h("h3", { text: "No gallery photos yet" }), h("p", { text: "Add photos above. Until then, the Gallery page shows your product photos." }));
  }

  async function addGallery(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    let ok = 0;
    toast(`Uploading ${files.length} ${files.length === 1 ? "photo" : "photos"}...`);
    let next = Math.max(0, ...state.data.gallery.map((g) => g.sort_order ?? 0));
    for (const file of files) {
      try {
        const name = await uploadPhoto(file);
        try { await run(sb.from("gallery_items").insert({ image: name, sort_order: ++next }).select("id").single(), "Could not add the photo."); ok++; }
        catch (err) { await removePhotos([name]); throw err; }
      } catch (err) { fail(err); }
    }
    if (ok) await reload(`${ok} ${ok === 1 ? "photo" : "photos"} added`);
  }
  $("#g-input").addEventListener("change", (e) => { addGallery(e.target.files); e.target.value = ""; });
  dropArea($("#g-drop"), addGallery);

  // ---- testimonials ----------------------------------------------------

  const qDialog = $("#quote-dialog"), qForm = $("#quote-form");
  let editingQuote = null;
  function renderQuotes() {
    const quotes = state.data.quotes;
    $("#q-list").replaceChildren(...quotes.map((q, i) => {
      const move = (delta) => async () => {
        const ids = quotes.map((x) => x.id);
        ids.splice(i + delta, 0, ids.splice(i, 1)[0]);
        try { await Promise.all(ids.map((id, pos) => run(sb.from("testimonials").update({ sort_order: pos + 1 }).eq("id", id).select("id").single(), "Could not reorder."))); await reload(); } catch (err) { fail(err); }
      };
      return h("li", { class: "row" },
        h("div", { class: "row-main" }, h("p", { class: "row-title", text: q.author + (q.detail ? `, ${q.detail}` : "") }), h("p", { class: "row-sub", text: q.quote })),
        h("div", { class: "row-actions" },
          h("button", { class: "link-btn", type: "button", text: "Edit", onclick: () => openQuote(q) }),
          h("button", { class: "link-btn", type: "button", text: "Up", disabled: i === 0, onclick: move(-1) }),
          h("button", { class: "link-btn", type: "button", text: "Down", disabled: i === quotes.length - 1, onclick: move(1) }),
          h("button", { class: "link-btn danger", type: "button", text: "Delete", onclick: async () => {
            if (!(await confirmDialog("Delete this testimonial?", "It is removed from the website.", "Delete"))) return;
            try { await run(sb.from("testimonials").delete().eq("id", q.id).select("id").single(), "Could not delete."); await reload("Testimonial deleted"); } catch (err) { fail(err); }
          } })));
    }));
    const empty = $("#q-empty");
    empty.hidden = quotes.length > 0;
    if (!quotes.length) empty.replaceChildren(h("h3", { text: "No testimonials yet" }), h("p", { text: "The Client words section stays hidden on the website until you add one." }));
  }
  function openQuote(q) {
    editingQuote = q || null;
    $("#qd-title").textContent = q ? "Edit testimonial" : "Add a testimonial";
    showError("#qd-error", "");
    qForm.quote.value = q ? q.quote : ""; qForm.author.value = q ? q.author : ""; qForm.detail.value = q ? q.detail : "";
    qDialog.showModal();
  }
  $("#add-quote").addEventListener("click", () => openQuote(null));
  $("#qd-close").addEventListener("click", () => qDialog.close());
  $("#qd-cancel").addEventListener("click", () => qDialog.close());
  qForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = { quote: qForm.quote.value.trim(), author: qForm.author.value.trim(), detail: qForm.detail.value.trim() };
    if (!body.quote || !body.author) return showError("#qd-error", "Add what they said and their name.");
    const save = $("#qd-save");
    save.disabled = true;
    try {
      const next = Math.max(0, ...state.data.quotes.map((x) => x.sort_order ?? 0)) + 1;
      await run(editingQuote ? sb.from("testimonials").update(body).eq("id", editingQuote.id).select("id").single() : sb.from("testimonials").insert({ ...body, sort_order: next }).select("id").single(), "Could not save the testimonial.");
      qDialog.close();
      await reload("Testimonial saved");
    } catch (err) { showError("#qd-error", err.message); }
    finally { save.disabled = false; }
  });

  // ---- website text and photos (built from the content schema) -----------

  const settingsForm = $("#settings-form");
  let fieldControls = {};

  function renderContent() {
    $("#s-groups").replaceChildren(...SCHEMA.groups.map((g) =>
      h("button", { class: "chip", type: "button", text: g.label, "aria-pressed": String(state.group === g.id), onclick: () => { state.group = g.id; renderContent(); } })));
    const group = SCHEMA.groups.find((g) => g.id === state.group);
    fieldControls = {};
    const nodes = [];
    if (group.hint) nodes.push(h("p", { class: "group-hint", text: group.hint }));
    for (const f of SCHEMA.fields.filter((x) => x.group === group.id)) {
      const current = state.data.settings[f.key] || "";
      if (f.type === "image") {
        const ctl = imageField(current);
        fieldControls[f.key] = ctl;
        nodes.push(h("div", { class: "field" }, h("span", { class: "lbl", text: f.label }), ctl.el));
        continue;
      }
      const id = "s-" + f.key.replace(/\./g, "-");
      const input = f.type === "long" ? h("textarea", { id, rows: f.max > 400 ? "5" : "3", maxlength: String(f.max), placeholder: f.default }) : h("input", { id, maxlength: String(f.max), placeholder: f.default });
      input.value = current;
      fieldControls[f.key] = { get: () => input.value.trim(), el: input };
      nodes.push(h("div", { class: "field" }, h("label", { for: id, class: "lbl", text: f.label }), input,
        f.key === "whatsapp" ? h("small", { text: "Enquiry buttons open a WhatsApp chat with this number. A 10-digit number is treated as +91." }) : null,
        f.key === "map_embed" ? h("small", { text: "On Google Maps choose Share, then Embed a map, and paste the whole code or just the link." }) : null,
        f.key === "instagram" ? h("small", { text: "Just the username, for example jor.rentals." }) : null));
    }
    nodes.push(h("p", { class: "form-error", id: "settings-error", role: "alert", hidden: true }));
    nodes.push(h("div", { class: "form-actions" }, h("button", { class: "btn btn-primary", type: "submit", text: `Save ${group.label.toLowerCase()}` })));
    settingsForm.replaceChildren(...nodes);
  }

  function cleanValue(key, raw) {
    let v = raw;
    if (key === "whatsapp") {
      let d = v.replace(/\D/g, "");
      if (d.length === 10) d = "91" + d;
      if (d && (d.length < 11 || d.length > 15)) throw new Error("WhatsApp number should be a 10-digit mobile number, or include the country code.");
      return d;
    }
    if (key === "instagram") {
      const handle = (v.match(/instagram\.com\/([A-Za-z0-9._]+)/) || [])[1] || v.replace(/^@/, "");
      if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) throw new Error("Instagram should be just the username, for example jor.rentals.");
      return handle;
    }
    if (key === "map_embed") {
      const m = v.match(/src=["']([^"']+)["']/);
      if (m) v = m[1].replace(/&amp;/g, "&");
      if (v && !/^https:\/\/www\.google\.com\/maps\/embed\?/.test(v)) throw new Error("The map must be the Embed a map link from Google Maps.");
      return v;
    }
    if (key === "facebook" || key === "youtube") {
      if (v && !/^https:\/\/\S+$/.test(v)) throw new Error("Links must start with https://");
      return v;
    }
    if (key === "email" && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error("That email address does not look right.");
    return v;
  }

  settingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#settings-error", "");
    const group = state.group;
    const fields = SCHEMA.fields.filter((f) => f.group === group);
    try {
      const rows = fields.map((f) => ({ key: f.key, value: cleanValue(f.key, fieldControls[f.key].get()) }));
      const old = fields.filter((f) => f.type === "image").map((f) => state.data.settings[f.key]).filter(Boolean);
      await run(sb.from("settings").upsert(rows), "Could not save.");
      const kept = new Set(rows.map((r) => r.value));
      await removePhotos(old.filter((f) => !kept.has(f)));
      await reload("Saved. The website now shows your changes.");
    } catch (err) { showError("#settings-error", err.message); }
  });

  // ---- password --------------------------------------------------------

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#password-error", "");
    const f = e.currentTarget;
    try {
      if (f.new.value.length < 8) throw new Error("Use at least 8 characters for the new password.");
      const check = await sb.auth.signInWithPassword({ email: state.email, password: f.current.value });
      if (check.error) throw new Error(check.error.code === "invalid_credentials" ? "Your current password is not right." : loginMessage(check.error));
      const { error } = await sb.auth.updateUser({ password: f.new.value });
      if (error) throw new Error(/same|different/i.test(error.message) ? "Choose a password you have not used before." : friendly(error, "Could not change the password. Try again."));
      f.reset();
      toast("Password changed");
    } catch (err) { showError("#password-error", err.message); }
  });

  // ---- start -----------------------------------------------------------

  sb.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") { state.email = ""; showLogin(); } });
  enter().catch((err) => showError("#login-error", err.message));
})();

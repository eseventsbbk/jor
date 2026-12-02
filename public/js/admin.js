(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);

  // Text always goes in via textContent, so nothing typed into the admin
  // panel can inject markup into the page.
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
  const BUCKET = cfg.bucket;
  const MAX_PHOTOS = 8;
  const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
  const rupees = (n) => "₹" + new Intl.NumberFormat("en-IN").format(n);
  const photoUrl = (file) => `${cfg.url}/storage/v1/object/public/${BUCKET}/${file}`;
  const state = { data: null, filterCategory: "", query: "", email: "" };

  // Logged-in sessions are kept in this browser so the owner stays logged in.
  const sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  // ---- talking to Supabase ---------------------------------------------

  function friendly(error, fallback) {
    const code = error && error.code;
    const msg = (error && error.message) || "";
    if (code === "PGRST303" || /jwt expired/i.test(msg)) return "Your session has ended. Log in again.";
    if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "This login is not allowed to make changes. Log in again, or ask the site owner to add your email.";
    if (code === "23505") return "That name is already used. Pick a different one.";
    if (code === "23503") return "This is still in use, so it can't be removed yet.";
    if (code === "23514") return "One of the values is not allowed. Check the prices and photos.";
    if (code === "PGRST116") return "That item was not found. It may have been deleted. Reload the page.";
    if (/failed to fetch|networkerror|load failed/i.test(msg) || (error && error.name === "TypeError")) {
      return "Could not reach the server. Check your connection and try again.";
    }
    return fallback || "Something went wrong. Try again.";
  }

  // Run one Supabase call and return its data, or throw a message a person can read.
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
    if (!names.length) return;
    try { await storage().remove(names); } catch { /* a leftover file is harmless */ }
  }

  function randomName(ext) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") + "." + ext;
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

  // ---- log in / out ----------------------------------------------------

  function showLogin() {
    $("#app").hidden = true;
    $("#login").hidden = false;
    $("#login-password").value = "";
    (state.email ? $("#login-password") : $("#login-email")).focus();
  }

  function loginMessage(error) {
    if (error.status === 429 || error.code === "over_request_rate_limit") return "Too many attempts. Wait a few minutes and try again.";
    if (error.code === "email_not_confirmed") return "This email has not been confirmed yet. Ask the site owner to confirm it in Supabase.";
    if (error.code === "invalid_credentials" || /invalid login/i.test(error.message || "")) return "That email or password is not right.";
    return friendly(error, "Could not log in. Try again.");
  }

  // After a login, make sure this account is on the admin list.
  async function enter() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showLogin(); return; }
    const { data, error } = await sb.rpc("is_admin");
    if (error || data !== true) {
      await sb.auth.signOut();
      state.email = "";
      showLogin();
      throw new Error(error ? friendly(error) : "This login is not set up as a Jor admin. Ask the site owner to add your email.");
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
      const { error } = await sb.auth.signInWithPassword({
        email: $("#login-email").value.trim(),
        password: $("#login-password").value,
      });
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

  const tabNames = ["products", "categories", "settings"];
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
      if (e.key === "ArrowRight") selectTab(tabNames[(i + 1) % 3], true);
      if (e.key === "ArrowLeft") selectTab(tabNames[(i + 2) % 3], true);
    });
  });

  // ---- load + render ---------------------------------------------------

  async function load() {
    const [settings, categories, products] = await Promise.all([
      run(sb.from("settings").select("key, value"), "Could not load the shop details."),
      run(sb.from("categories").select("id, name").order("sort_order").order("id"), "Could not load the categories."),
      run(sb.from("products").select("*")
        .order("featured", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }), "Could not load the products."),
    ]);
    state.data = {
      settings: Object.fromEntries(settings.map((row) => [row.key, row.value])),
      categories,
      products,
    };
    renderProducts();
    renderCategories();
    fillSettings();
  }

  const catName = (id) => (state.data.categories.find((c) => c.id === id) || {}).name || "No category";

  function renderProducts() {
    const { products, categories } = state.data;

    const select = $("#p-category");
    select.replaceChildren(h("option", { value: "", text: "All categories" }),
      ...categories.map((c) => h("option", { value: String(c.id), text: c.name })));
    select.value = state.filterCategory;

    const q = state.query.trim().toLowerCase();
    const shown = products.filter((p) =>
      (!state.filterCategory || String(p.category_id) === state.filterCategory) &&
      (!q || p.name.toLowerCase().includes(q)));

    $("#p-count").textContent = products.length
      ? `${shown.length} of ${products.length} ${products.length === 1 ? "product" : "products"}`
      : "";
    $("#p-list").replaceChildren(...shown.map(productRow));

    const empty = $("#p-empty");
    empty.hidden = shown.length > 0;
    if (shown.length) return;
    if (!categories.length) {
      empty.replaceChildren(
        h("h3", { text: "Start with a category" }),
        h("p", { text: "Every product belongs to a category, such as Necklace sets or Bangles. Add your first one, then come back to add products." }),
        h("button", { class: "btn btn-primary", type: "button", text: "Add a category", onclick: () => { selectTab("categories"); $("#cat-name").focus(); } }));
    } else if (!products.length) {
      empty.replaceChildren(
        h("h3", { text: "No products yet" }),
        h("p", { text: "Add your first piece with a photo, the rent and a short description. It shows on the website straight away." }),
        h("button", { class: "btn btn-primary", type: "button", text: "Add a product", onclick: () => openProduct(null) }));
    } else {
      empty.replaceChildren(h("h3", { text: "No products match" }), h("p", { text: "Try a different name or category." }));
    }
  }

  function productRow(p) {
    const price = p.rent_price != null ? `${rupees(p.rent_price)} ${p.price_note}` : "No rent set";
    const box = h("input", { type: "checkbox" });
    box.checked = p.available;
    box.addEventListener("change", async () => {
      try {
        await run(sb.from("products").update({ available: box.checked }).eq("id", p.id).select("id").single(),
          "Could not update the product.");
        p.available = box.checked;
        toast(box.checked ? `${p.name} is available again` : `${p.name} is marked out on rent`);
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message, true);
      }
    });
    return h("li", { class: "row" },
      h("div", { class: "thumb-cell" }, p.images[0] ? h("img", { src: photoUrl(p.images[0]), alt: "", loading: "lazy" }) : null),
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
    const ok = await confirmDialog(`Delete ${p.name}?`, "It disappears from the website and its photos are removed. This cannot be undone.", "Delete product");
    if (!ok) return;
    try {
      await run(sb.from("products").delete().eq("id", p.id).select("id").single(), "Could not delete the product.");
      await removePhotos(p.images);
      await load();
      toast("Product deleted");
    } catch (err) { toast(err.message, true); }
  }

  // ---- product form ----------------------------------------------------

  const form = $("#product-form");
  const dialog = $("#product-dialog");
  let editingId = null;
  let photos = [];              // { file, busy }
  let originalImages = [];      // photos the product had when the form opened
  let uploadedThisTime = new Set(); // photos uploaded while the form was open
  let saved = false;

  function openProduct(p) {
    if (!state.data.categories.length) {
      selectTab("categories");
      toast("Add a category first. Products need one.", true);
      $("#cat-name").focus();
      return;
    }
    editingId = p ? p.id : null;
    saved = false;
    originalImages = p ? [...p.images] : [];
    uploadedThisTime = new Set();
    $("#pd-title").textContent = p ? "Edit product" : "Add a product";
    showError("#pd-error", "");
    form.reset();
    form.category_id.replaceChildren(
      ...(p ? [] : [h("option", { value: "", text: "Choose a category" })]),
      ...state.data.categories.map((c) => h("option", { value: String(c.id), text: c.name })));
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
    } else {
      form.price_note.value = "per day";
      form.available.checked = true;
    }
    photos = p ? p.images.map((file) => ({ file, busy: false })) : [];
    renderPhotos();
    dialog.showModal();
  }

  // Closing the form without saving throws away photos uploaded during that visit.
  dialog.addEventListener("close", () => {
    if (!saved) removePhotos([...uploadedThisTime]);
  });

  function renderPhotos() {
    $("#photo-list").replaceChildren(...photos.map((ph, i) => {
      const frame = h("div", { class: "frame" + (ph.busy ? " busy" : "") },
        ph.file ? h("img", { src: photoUrl(ph.file), alt: `Photo ${i + 1}` }) : null,
        i === 0 && !ph.busy ? h("span", { class: "tag", text: "Cover" }) : null);
      const acts = h("div", { class: "acts" });
      if (!ph.busy) {
        if (i > 0) acts.append(h("button", { class: "link-btn", type: "button", text: "Make cover", onclick: () => { photos.unshift(photos.splice(i, 1)[0]); renderPhotos(); } }));
        acts.append(h("button", { class: "link-btn danger", type: "button", text: "Remove", "aria-label": `Remove photo ${i + 1}`, onclick: () => { photos.splice(i, 1); renderPhotos(); } }));
      }
      return h("li", { class: "photo" }, frame, acts);
    }));
    $("#drop").hidden = photos.length >= MAX_PHOTOS;
  }

  // Shrink big phone photos before upload: faster, and saves storage space.
  async function preparePhoto(file) {
    if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not a photo.`);
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
      if (blob) return blob;
    } catch { /* fall through to the original file */ }
    if (file.size <= MAX_PHOTO_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw new Error(`${file.name} could not be read. Save it as a JPG and try again.`);
  }

  async function uploadPhoto(blob) {
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const name = randomName(ext);
    const { error } = await storage().upload(name, blob, {
      contentType: blob.type || "image/jpeg",
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) {
      const msg = error.message || "";
      if (/maximum allowed size|too large|payload/i.test(msg)) throw new Error("That photo is too large. The limit is 5 MB.");
      if (/mime|not supported/i.test(msg)) throw new Error("Use a JPG, PNG or WebP photo.");
      throw new Error(friendly(error, "The photo did not upload. Try again."));
    }
    uploadedThisTime.add(name);
    return name;
  }

  async function addPhotos(fileList) {
    showError("#pd-error", "");
    const files = [...fileList].slice(0, MAX_PHOTOS - photos.length);
    if (fileList.length > files.length) showError("#pd-error", `Only ${MAX_PHOTOS} photos fit on one product. The extra ones were skipped.`);
    await Promise.all(files.map(async (file) => {
      const slot = { file: null, busy: true };
      photos.push(slot);
      renderPhotos();
      try {
        slot.file = await uploadPhoto(await preparePhoto(file));
        slot.busy = false;
      } catch (err) {
        photos.splice(photos.indexOf(slot), 1);
        showError("#pd-error", err.message);
      }
      renderPhotos();
    }));
  }

  $("#photo-input").addEventListener("change", (e) => { addPhotos(e.target.files); e.target.value = ""; });
  const drop = $("#drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); addPhotos(e.dataTransfer.files); });

  // "₹1,250" -> 1250. Empty means "not set".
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
    if (!form.category_id.value) { form.category_id.focus(); return showError("#pd-error", "Choose a category."); }
    let body;
    try {
      body = {
        name: form.name.value.trim(),
        category_id: Number(form.category_id.value),
        rent_price: money(form.rent_price.value, "Rent"),
        price_note: form.price_note.value.trim() || "per day",
        deposit: money(form.deposit.value, "Deposit"),
        description: form.description.value.trim(),
        material: form.material.value.trim(),
        occasion: form.occasion.value.trim(),
        available: form.available.checked,
        featured: form.featured.checked,
        images: photos.map((p) => p.file),
      };
    } catch (err) { return showError("#pd-error", err.message); }

    const save = $("#pd-save");
    save.disabled = true;
    try {
      const query = editingId
        ? sb.from("products").update(body).eq("id", editingId).select("id").single()
        : sb.from("products").insert(body).select("id").single();
      await run(query, "Could not save the product.");
      saved = true;
      // Photos the product no longer uses, or that were uploaded and then removed, are deleted.
      const keep = new Set(body.images);
      await removePhotos([...new Set([...originalImages, ...uploadedThisTime])].filter((f) => !keep.has(f)));
      dialog.close();
      await load();
      toast(editingId ? "Product saved" : "Product added");
    } catch (err) {
      showError("#pd-error", err.message);
    } finally {
      save.disabled = false;
    }
  });

  $("#pd-close").addEventListener("click", () => dialog.close());
  $("#pd-cancel").addEventListener("click", () => dialog.close());

  // ---- categories ------------------------------------------------------

  function categoryName(value) {
    const name = value.trim();
    if (!name) throw new Error("Give the category a name.");
    if (name.length > 40) throw new Error("Keep the category name under 40 characters.");
    return name;
  }

  function nameTaken(err, name) {
    return err.message === friendly({ code: "23505" }) ? new Error(`You already have a category called ${name}.`) : err;
  }

  function renderCategories() {
    const { categories, products } = state.data;
    $("#c-list").replaceChildren(...categories.map((c, i) => {
      const count = products.filter((p) => p.category_id === c.id).length;
      const input = h("input", { class: "rename", value: c.name, maxlength: "40", "aria-label": `Name of the ${c.name} category` });
      const move = (delta) => async () => {
        const ids = categories.map((x) => x.id);
        ids.splice(i + delta, 0, ids.splice(i, 1)[0]);
        try {
          await Promise.all(ids.map((id, pos) =>
            run(sb.from("categories").update({ sort_order: pos + 1 }).eq("id", id).select("id").single(), "Could not reorder the categories.")));
          await load();
        } catch (err) { toast(err.message, true); }
      };
      return h("li", { class: "row cat" },
        h("div", { class: "row-main" }, input,
          h("p", { class: "row-sub", text: count ? `${count} ${count === 1 ? "product" : "products"}` : "No products yet" })),
        h("div", { class: "row-actions" },
          h("button", {
            class: "link-btn", type: "button", text: "Save name",
            onclick: async () => {
              try {
                const name = categoryName(input.value);
                await run(sb.from("categories").update({ name }).eq("id", c.id).select("id").single(), "Could not rename the category.")
                  .catch((err) => { throw nameTaken(err, name); });
                await load();
                toast("Category renamed");
              } catch (err) { toast(err.message, true); }
            },
          }),
          h("button", { class: "link-btn", type: "button", text: "Up", "aria-label": `Move ${c.name} up`, disabled: i === 0, onclick: move(-1) }),
          h("button", { class: "link-btn", type: "button", text: "Down", "aria-label": `Move ${c.name} down`, disabled: i === categories.length - 1, onclick: move(1) }),
          h("button", {
            class: "link-btn danger", type: "button", text: "Delete", "aria-label": `Delete ${c.name}`,
            disabled: count > 0, title: count ? "Move or delete its products first" : null,
            onclick: async () => {
              if (!(await confirmDialog(`Delete ${c.name}?`, "The category is removed from the website filters.", "Delete category"))) return;
              try {
                await run(sb.from("categories").delete().eq("id", c.id).select("id").single(), "Could not delete the category.");
                await load();
                toast("Category deleted");
              } catch (err) { toast(err.message, true); }
            },
          })));
    }));
  }

  $("#cat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const name = categoryName($("#cat-name").value);
      const next = Math.max(0, ...state.data.categories.map((c) => c.sort_order ?? 0)) + 1;
      await run(sb.from("categories").insert({ name, sort_order: next }).select("id").single(), "Could not add the category.")
        .catch((err) => { throw nameTaken(err, name); });
      $("#cat-name").value = "";
      await load();
      toast("Category added");
      $("#cat-name").focus();
    } catch (err) { toast(err.message, true); }
  });

  // ---- shop details ----------------------------------------------------

  const settingsForm = $("#settings-form");
  const SETTING_KEYS = ["business_name", "tagline", "whatsapp", "phone", "address", "hours", "instagram", "rental_terms"];

  function fillSettings() {
    for (const [key, value] of Object.entries(state.data.settings)) {
      if (settingsForm.elements[key]) settingsForm.elements[key].value = value;
    }
  }

  function cleanSettings() {
    const v = Object.fromEntries(SETTING_KEYS.map((k) => [k, settingsForm.elements[k].value.trim()]));
    if (!v.business_name) throw new Error("Business name is required.");

    let digits = v.whatsapp.replace(/\D/g, "");
    if (digits.length === 10) digits = "91" + digits;
    if (digits && (digits.length < 11 || digits.length > 15)) {
      throw new Error("WhatsApp number should be a 10-digit mobile number, or include the country code.");
    }
    v.whatsapp = digits;

    const handle = (v.instagram.match(/instagram\.com\/([A-Za-z0-9._]+)/) || [])[1] || v.instagram.replace(/^@/, "");
    if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) throw new Error("Instagram should be just the username, for example jor.rentals.");
    v.instagram = handle;
    return v;
  }

  settingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#settings-error", "");
    try {
      const values = cleanSettings();
      await run(sb.from("settings").upsert(Object.entries(values).map(([key, value]) => ({ key, value }))),
        "Could not save the shop details.");
      await load();
      toast("Shop details saved");
    } catch (err) { showError("#settings-error", err.message); }
  });

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("#password-error", "");
    const f = e.currentTarget;
    try {
      if (f.new.value.length < 8) throw new Error("Use at least 8 characters for the new password.");
      const check = await sb.auth.signInWithPassword({ email: state.email, password: f.current.value });
      if (check.error) throw new Error(check.error.code === "invalid_credentials" ? "Your current password is not right." : loginMessage(check.error));
      const { error } = await sb.auth.updateUser({ password: f.new.value });
      if (error) {
        throw new Error(/same|different/i.test(error.message) ? "Choose a password you have not used before." : friendly(error, "Could not change the password. Try again."));
      }
      f.reset();
      toast("Password changed");
    } catch (err) { showError("#password-error", err.message); }
  });

  // ---- start -----------------------------------------------------------

  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") { state.email = ""; showLogin(); }
  });

  enter().catch((err) => showError("#login-error", err.message));
})();

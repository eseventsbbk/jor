// The Book and Contact forms. They save to the database table "inquiries".
// The page only says "sent" when the database has really accepted the enquiry.
(async () => {
  "use strict";
  const { h, $ } = Jor;
  const form = $("#inquiry-form");
  if (!form) return;
  await Jor.ready;
  const kind = form.dataset.kind;

  // Contact page: map, only from details the owner has entered.
  const mapBox = $("#map");
  if (mapBox) {
    const src = Jor.s.map_embed || "";
    if (/^https:\/\/www\.google\.com\/maps\/embed\?/.test(src)) {
      mapBox.append(h("iframe", { src, title: "Map showing where to find us", loading: "lazy", referrerpolicy: "no-referrer-when-downgrade", allowfullscreen: "" }));
      mapBox.hidden = false;
    }
    if (Jor.s.address) {
      const link = $("#map-link");
      link.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(Jor.s.address + ", Barabanki, Uttar Pradesh");
      link.hidden = false;
    }
  }
  const params = new URLSearchParams(location.search);

  // Dates can't be in the past; the end date can't be before the start.
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const today = iso(new Date());
  const from = form.elements.event_date, to = form.elements.event_end_date;
  if (from && to) {
    from.min = to.min = today;
    from.addEventListener("change", () => { to.min = from.value || today; if (to.value && to.value < to.min) to.value = ""; });
  }

  if (kind === "booking") {
    const pre = params.get("piece") || params.get("interest");
    if (pre) form.elements.interest.value = pre.slice(0, 200);
    try {
      const [cats, prods] = await Promise.all([Jor.categories(), Jor.products()]);
      $("#interests").replaceChildren(...[...cats.map((c) => c.name), ...prods.map((p) => p.name)].map((n) => h("option", { value: n })));
    } catch { /* free text still works */ }
  }

  const errorBox = $("#form-error");
  const fieldOf = (name) => form.elements[name].closest(".field");

  function clearErrors() {
    errorBox.hidden = true;
    for (const f of form.querySelectorAll(".field")) {
      f.classList.remove("invalid");
      f.querySelector(".field-err")?.remove();
      f.querySelector("input, textarea")?.removeAttribute("aria-invalid");
    }
  }
  function fieldError(name, message) {
    const f = fieldOf(name), input = form.elements[name];
    f.classList.add("invalid");
    input.setAttribute("aria-invalid", "true");
    const id = `err-${name}`;
    f.append(h("p", { class: "field-err", id, text: message }));
    input.setAttribute("aria-describedby", id);
  }

  function validate(v) {
    const problems = [];
    if (v.name.length < 2) problems.push(["name", "Enter your name."]);
    const digits = v.phone.replace(/[\s\-()]/g, "");
    if (!/^\+?\d{10,15}$/.test(digits)) problems.push(["phone", "Enter a phone number we can call, such as 98765 43210."]);
    if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) problems.push(["email", "That email address does not look right."]);
    if (kind === "contact" && v.message.length < 3) problems.push(["message", "Write a short message."]);
    if (kind === "booking") {
      if (v.event_date && v.event_date < today) problems.push(["event_date", "Choose today or a later date."]);
      if (v.event_end_date && !v.event_date) problems.push(["event_date", "Choose the first date too."]);
      if (v.event_date && v.event_end_date && v.event_end_date < v.event_date) problems.push(["event_end_date", "The last date can't be before the first."]);
    }
    return { problems, phone: digits };
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();
    const data = new FormData(form);
    const val = (k) => String(data.get(k) || "").trim();
    const v = {
      name: val("name"), phone: val("phone"), email: val("email"), message: val("message"),
      occasion: val("occasion"), location: val("location"), interest: val("interest"), budget: val("budget"),
      event_date: val("event_date"), event_end_date: val("event_end_date"),
    };
    const { problems, phone } = validate(v);
    if (problems.length) {
      for (const [name, msg] of problems) fieldError(name, msg);
      errorBox.textContent = "Please fix the highlighted fields.";
      errorBox.hidden = false;
      form.elements[problems[0][0]].focus();
      return;
    }

    // A hidden field that real visitors never fill. Bots do.
    if (val("website")) return finish(v);

    const button = $("button[type=submit]", form);
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    const body = {
      kind, name: v.name, phone, email: v.email, message: v.message,
      occasion: v.occasion, location: v.location, interest: v.interest, budget: v.budget,
      event_date: v.event_date || null, event_end_date: v.event_end_date || null,
    };
    try {
      const { error } = await Jor.sb.from("inquiries").insert(body);
      if (error) throw error;
      finish(v);
    } catch (err) {
      const busy = err && err.code === "P0001";
      const net = !err || err.name === "TypeError" || /failed to fetch|network|load failed/i.test(err.message || "");
      errorBox.textContent = busy
        ? "We are getting a lot of messages right now. Please try again in a few minutes, or call us."
        : net
          ? "Your message was not sent. Check your connection and try again."
          : "Your message was not sent because something went wrong on our side. Please try again, or contact us directly.";
      errorBox.hidden = false;
      button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });

  function finish(v) {
    form.hidden = true;
    const done = $("#form-done");
    done.hidden = false;
    const wa = $("#done-wa");
    const url = Jor.wa(`Hello ${Jor.s.business_name}, this is ${v.name}. I just sent an enquiry on your website${v.interest ? " about " + v.interest : ""}${v.event_date ? " for " + v.event_date : ""}.`);
    if (wa && url) { wa.href = url; wa.hidden = false; }
    const heading = done.querySelector("h2, h3");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    done.scrollIntoView({ behavior: "smooth", block: "center" });
  }
})();

// Interface behaviour shared by every page: intro, smooth scroll, cursor,
// scrollbar, back to top, menu, headline reveals and page transitions.
// Every piece is optional. If one fails, the page still works.
(() => {
  "use strict";
  const Jor = window.Jor;
  const root = document.documentElement;
  const { $, $$ } = Jor;
  const rm = root.classList.contains("rm");
  const fine = root.classList.contains("fine");
  const guard = (fn) => { try { fn(); } catch (e) { /* never let decoration break the page */ } };

  let loco = null;
  let started = false;
  let io = null;

  // ---- reveal bookkeeping --------------------------------------------
  // Anything marked .rv or data-split is watched by Locomotive Scroll
  // (data-scroll) and gets the class "in" when it enters the viewport.
  function prepare(scope) {
    for (const el of $$(".rv, [data-split]", scope)) {
      if (!el.hasAttribute("data-scroll")) {
        el.setAttribute("data-scroll", "");
        el.setAttribute("data-scroll-class", "in");
      }
    }
  }

  function observe(scope) {
    if (!("IntersectionObserver" in window)) { for (const el of $$("[data-scroll-class]", scope)) el.classList.add("in"); return; }
    io ||= new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    for (const el of $$("[data-scroll-class]", scope)) if (!el.classList.contains("in")) io.observe(el);
  }

  const useLoco = !rm && fine && typeof window.LocomotiveScroll === "function";

  function startMotion() {
    if (started) return;
    started = true;
    prepare(document);
    if (rm) { for (const el of $$("[data-scroll-class]")) el.classList.add("in"); return; }
    if (useLoco) guard(() => { loco = new window.LocomotiveScroll({ lenisOptions: { lerp: 0.09, wheelMultiplier: 0.9 }, scrollCallback: () => {} }); });
    if (!loco) observe(document);
  }

  Jor.motion = {
    // Call after rendering new content into `container`.
    add(container) {
      prepare(container);
      if (!started) return;
      if (rm) { for (const el of $$("[data-scroll-class]", container)) el.classList.add("in"); return; }
      if (loco) guard(() => { loco.addScrollElements(container); loco.resize(); });
      else observe(container);
    },
    lock(on) {
      root.classList.toggle("locked", on);
      if (loco) guard(() => (on ? loco.stop() : loco.start()));
    },
    scrollTo(target) {
      if (loco) return guard(() => loco.scrollTo(target, { duration: 1.1 }));
      const y = typeof target === "number" ? target : (target.getBoundingClientRect().top + window.scrollY - 80);
      window.scrollTo({ top: y, behavior: rm ? "auto" : "smooth" });
    },
  };

  // ---- headline word reveals ------------------------------------------
  function split() {
    for (const el of $$("[data-split]")) {
      if (el.classList.contains("is-split")) continue;
      const text = el.textContent.trim();
      el.setAttribute("aria-label", text);
      const words = text.split(/\s+/);
      el.replaceChildren(...words.flatMap((w, i) => {
        const word = document.createElement("span");
        word.className = "w";
        word.setAttribute("aria-hidden", "true");
        word.style.setProperty("--i", i);
        const inner = document.createElement("span");
        inner.className = "wi";
        inner.textContent = w;
        word.append(inner);
        return i < words.length - 1 ? [word, document.createTextNode(" ")] : [word];
      }));
      el.classList.add("is-split");
    }
  }

  // ---- intro (first visit only) ----------------------------------------
  const splash = $("#splash");
  let introFinished = false;
  function finishIntro() {
    if (introFinished) return;
    introFinished = true;
    try { localStorage.setItem("jor_intro", "1"); } catch (e) { /* private mode */ }
    if (splash && root.classList.contains("splash-on")) {
      splash.classList.add("out");
      setTimeout(() => { root.classList.remove("splash-on"); root.classList.add("is-ready"); startMotion(); }, rm ? 0 : 650);
    } else {
      root.classList.add("is-ready");
      startMotion();
    }
  }

  const contentReady = Promise.race([Jor.ready, new Promise((r) => setTimeout(r, 2500))]).then(() => guard(split));

  if (root.classList.contains("splash-on")) {
    const t0 = performance.now();
    const loaded = new Promise((r) => (document.readyState === "complete" ? r() : window.addEventListener("load", r, { once: true })));
    Promise.race([Promise.all([loaded, contentReady]), new Promise((r) => setTimeout(r, 3200))]).then(() => {
      setTimeout(finishIntro, Math.max(0, 1600 - (performance.now() - t0)));
    });
    splash && splash.addEventListener("click", finishIntro);
  } else {
    contentReady.then(finishIntro);
  }

  // ---- header, scroll state, back to top, scrollbar ----------------------
  const hdr = $("#hdr");
  const toTop = $("#to-top");
  let lastY = window.scrollY;
  let scrollTimer;

  function onScroll() {
    const y = window.scrollY;
    hdr && hdr.classList.toggle("scrolled", y > 30);
    if (hdr) {
      const goingDown = y > lastY + 4, goingUp = y < lastY - 4;
      if (goingDown && y > 480 && !root.classList.contains("menu-open")) hdr.classList.add("away");
      else if (goingUp || y < 200) hdr.classList.remove("away");
    }
    lastY = y;
    if (toTop) {
      const show = y > 120;
      toTop.classList.toggle("show", show);
      toTop.tabIndex = show ? 0 : -1;
    }
    root.classList.add("scrolling");
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => root.classList.remove("scrolling"), 900);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  hdr && hdr.addEventListener("focusin", () => hdr.classList.remove("away"));

  toTop && toTop.addEventListener("click", () => Jor.motion.scrollTo(0));

  // In-page anchors (the scroll cue on the home page).
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute("href") === "#") return;
    const target = document.getElementById(a.getAttribute("href").slice(1));
    if (target) { e.preventDefault(); Jor.motion.scrollTo(target); }
  });

  // ---- mobile menu -----------------------------------------------------
  const burger = $("#burger");
  const menu = $("#menu");
  function setMenu(open) {
    root.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menu.setAttribute("aria-hidden", String(!open));
    menu.inert = !open;
    Jor.motion.lock(open);
    if (open) { hdr.classList.remove("away"); const first = $("a", menu); first && setTimeout(() => first.focus({ preventScroll: true }), 120); }
    else if (document.activeElement && menu.contains(document.activeElement)) burger.focus();
  }
  if (burger && menu) {
    burger.addEventListener("click", () => setMenu(!root.classList.contains("menu-open")));
    menu.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("menu-open")) setMenu(false); });
    window.matchMedia("(min-width: 960px)").addEventListener("change", (m) => { if (m.matches) setMenu(false); });
    // Keep keyboard focus inside the open menu.
    menu.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const f = [...$$("a, button", menu), burger];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  // ---- custom cursor (mouse and trackpad only) ---------------------------
  if (fine) guard(() => {
    const cur = $("#cur");
    const ring = $(".cur-ring", cur);
    const dot = $(".cur-dot", cur);
    let x = -100, y = -100, rx = -100, ry = -100, raf = 0, shown = false;
    const smooth = !rm;

    const draw = () => {
      raf = 0;
      rx += (x - rx) * (smooth ? 0.2 : 1);
      ry += (y - ry) * (smooth ? 0.2 : 1);
      ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
      dot.style.transform = `translate3d(${x}px,${y}px,0)`;
      if (Math.abs(x - rx) > 0.1 || Math.abs(y - ry) > 0.1) raf = requestAnimationFrame(draw);
    };
    window.addEventListener("mousemove", (e) => {
      x = e.clientX; y = e.clientY;
      if (!shown) { shown = true; rx = x; ry = y; root.classList.add("cursor-on"); }
      if (!raf) raf = requestAnimationFrame(draw);
    }, { passive: true });
    document.addEventListener("mouseleave", () => root.classList.remove("cursor-on"));
    document.addEventListener("mouseenter", () => shown && root.classList.add("cursor-on"));
    window.addEventListener("mousedown", () => cur.classList.add("down"));
    window.addEventListener("mouseup", () => cur.classList.remove("down"));

    document.addEventListener("mouseover", (e) => {
      const t = e.target;
      const view = t.closest("[data-cursor='view']");
      const text = t.closest("input, textarea, select");
      const link = t.closest("a, button, summary, label, .chip, [role='button']");
      cur.classList.toggle("is-text", !!text);
      cur.classList.toggle("is-view", !!view && !text);
      cur.classList.toggle("is-link", !!link && !view && !text);
    });

    // Buttons lean gently toward the pointer.
    if (!rm) {
      for (const el of $$("[data-magnetic]")) {
        el.addEventListener("mousemove", (e) => {
          const r = el.getBoundingClientRect();
          const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
          const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
          el.style.transform = `translate(${dx * 10}px, ${dy * 8}px)`;
        });
        el.addEventListener("mouseleave", () => { el.style.transform = ""; });
      }
    }
  });

  // ---- page transitions --------------------------------------------------
  // Browsers with cross-document View Transitions animate by themselves (see
  // site.css). Others get a quick fade out before navigating.
  if (!("onpagereveal" in window)) {
    root.classList.add("no-vt");
    if (!rm) {
      document.addEventListener("click", (e) => {
        const a = e.target.closest("a[href]");
        if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (a.target || a.hasAttribute("download") || a.origin !== location.origin) return;
        if (a.pathname === location.pathname && a.search === location.search) return;
        e.preventDefault();
        root.classList.add("leaving");
        setTimeout(() => { location.href = a.href; }, 260);
      });
      window.addEventListener("pageshow", (e) => { if (e.persisted) root.classList.remove("leaving"); });
    }
  }

  // ---- clean up when the page goes away ---------------------------------
  window.addEventListener("pagehide", (e) => {
    if (e.persisted || !loco) return;
    guard(() => loco.destroy());
    loco = null;
  });
})();

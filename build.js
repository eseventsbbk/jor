// Assembles the website: src/pages + src/partials + public/  ->  dist/
// No dependencies. Run: node build.js   (Vercel runs it on every deploy.)
const fs = require("fs");
const path = require("path");

const SITE = (process.env.SITE_URL || "https://jorbbk.vercel.app").replace(/\/$/, "");
const root = __dirname;
const out = path.join(root, "dist");
const schema = require("./public/js/content-schema.js");
const defaults = Object.fromEntries(schema.fields.map((f) => [f.key, f.default]));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "public"), out, { recursive: true });

const partials = {
  header: read("src/partials/header.html"),
  footer: read("src/partials/footer.html"),
  splash: read("src/partials/splash.html"),
  extras: read("src/partials/extras.html"),
};
const layout = read("src/partials/layout.html");

// {{some.key}} becomes the default text for that key. {{@name}} inserts a partial.
function fill(html) {
  return html
    .replace(/\{\{@(\w+)\}\}/g, (_, n) => {
      if (!(n in partials)) throw new Error("Unknown partial " + n);
      return fill(partials[n]);
    })
    .replace(/\{\{([a-z0-9_.]+)\}\}/g, (m, k) => {
      if (!(k in defaults)) throw new Error("Unknown content key " + k);
      return esc(defaults[k]);
    });
}

const sitemap = [];
for (const file of fs.readdirSync(path.join(root, "src/pages")).filter((f) => f.endsWith(".html"))) {
  const src = read("src/pages/" + file);
  const meta = JSON.parse(src.match(/^<!--(.*?)-->/s)[1]);
  let body = src.replace(/^<!--.*?-->\s*/s, "");
  const name = file.replace(/\.html$/, "");

  let page;
  if (meta.raw) {
    page = body;
  } else {
    const seoKey = "seo." + meta.page;
    const title = meta.title || defaults[seoKey + ".title"];
    const desc = meta.description || defaults[seoKey + ".description"];
    const canonical = SITE + (meta.path === "/" ? "/" : meta.path);
    let main = fill(body);
    let header = fill(partials.header).replace(/data-nav="(\w+)"/g, (m, n) => (n === meta.nav ? m + ' aria-current="page"' : m));
    page = fill(layout)
      .replace(/\{\{TITLE\}\}/g, () => esc(title))
      .replace(/\{\{DESCRIPTION\}\}/g, () => esc(desc))
      .replace(/\{\{CANONICAL\}\}/g, canonical)
      .replace(/\{\{SITE\}\}/g, SITE)
      .replace("{{ROBOTS}}", meta.noindex ? "noindex, follow" : "index, follow")
      .replace("{{PAGE}}", meta.page || name)
      .replace("{{HEADER}}", () => header)
      .replace("{{SCRIPTS}}", (meta.scripts || []).map((s) => `<script src="/js/pages/${s}.js" defer></script>`).join("\n  "))
      .replace("{{MAIN}}", () => main);
    if (meta.index !== false && !meta.noindex) sitemap.push(canonical);
  }
  fs.writeFileSync(path.join(out, file), page);
}

const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(
  path.join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    sitemap.sort().map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join("\n") +
    `\n</urlset>\n`
);
fs.writeFileSync(path.join(out, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log("Built", fs.readdirSync(out).filter((f) => f.endsWith(".html")).join(", "));

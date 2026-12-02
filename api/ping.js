// Daily keep-alive. Supabase free projects pause after about a week without
// activity, so Vercel calls this once a day. It also proves the site can reach
// the database (open /api/ping to check).
const URL_ = "https://zbbjepaoqkgujxuzmovx.supabase.co";
const KEY = "sb_publishable_LVfkpoKMhBoeI8h8RzKJ0g_cdvYts7a";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const r = await fetch(`${URL_}/rest/v1/categories?select=id&limit=1`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    });
    res.status(r.ok ? 200 : 502).json({ ok: r.ok, database: r.status });
  } catch (e) {
    res.status(502).json({ ok: false, error: "unreachable" });
  }
};

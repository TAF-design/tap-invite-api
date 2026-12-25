import { supabase, isAdminRequest, setCors } from "../lib/supabase.js"; 

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const { data, error } = await supabase.from("admin_settings").select("*").eq("id", 1).single();
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ settings: data });
  }

  if (req.method === "POST") {
    if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
    const b = req.body || {};
    const { data, error } = await supabase.from("admin_settings").update({
      banner: b.banner,
      qris_name: b.qris_name,
      qris_image: b.qris_image,
      rek: b.rek,
      ad_reward: b.ad_reward,
      ad_cooldown_sec: b.ad_cooldown_sec,
      coin_rate_100: b.coin_rate_100,
      energy_regen_sec: b.energy_regen_sec,
      wr_card: b.wr_card,
      wr_roul: b.wr_roul,
      wr_crash: b.wr_crash,
      high_mult_chance_pct: b.high_mult_chance_pct,
      max_mult: b.max_mult,
      comm_game_pct: b.comm_game_pct,
      comm_ad_pct: b.comm_ad_pct,
      ref_signup_bonus: b.ref_signup_bonus,
      pyramid_pct: b.pyramid_pct,
      updated_at: new Date().toISOString()
    }).eq("id", 1).select().single();

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ ok: true, settings: data });
  }

  return res.status(405).end();
}

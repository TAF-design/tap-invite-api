import { supabase, isAdminRequest, setCors } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("admin_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, settings: data || {} });
  }

  if (req.method === "POST") {
    if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
    const s = (req.body && req.body.settings) || {};
    const row = {
      id: 1,
      banner: String(s.banner ?? ""),
      qris_name: String(s.qrisName ?? "GAMEPASS CANDY"),
      qris_image: String(s.qrisImage ?? ""),
      rek: s.rek && typeof s.rek === "object" ? s.rek : {},
      ad_reward: Math.max(0, Number(s.adReward ?? 250)),
      coin_rate_100: Math.max(1, Number(s.coinRate100 ?? 500)),
      energy_regen_sec: Math.max(2, Number(s.energyRegenSec ?? 15)),
      wr_card: Math.max(5, Math.min(95, Number(s.wrCard ?? 50))),
      wr_roul: Math.max(5, Math.min(95, Number(s.wrRoul ?? 48))),
      wr_crash: Math.max(5, Math.min(95, Number(s.wrCrash ?? 45))),
      high_mult_chance_pct: Math.max(0, Math.min(40, Number(s.highMultChancePct ?? 6))),
      max_mult: Math.max(2, Math.min(5000, Number(s.maxMult ?? 5000))),
      comm_game_pct: Math.max(0, Math.min(50, Number(s.commGamePct ?? 2))),
      comm_ad_pct: Math.max(0, Math.min(50, Number(s.commAdPct ?? 10))),
      ref_signup_bonus: Math.max(0, Number(s.refSignupBonus ?? 0)),
      pyramid_pct: s.pyramidPct && typeof s.pyramidPct === "object"
        ? s.pyramidPct
        : { tier1: 10, tier2: 4, tier3: 1 },
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from("admin_settings")
      .upsert(row, { onConflict: "id" })
      .select()
      .single();
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, settings: data });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

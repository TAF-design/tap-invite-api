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

    const adCoinReward = Math.max(
      1,
      Math.min(1000000, Number(s.ad_coin_reward ?? s.adCoinReward ?? s.adReward ?? 250))
    );
    const coinRate100k = Math.max(
      100,
      Math.min(
        1000000,
        Number(
          s.coin_rate_100k ??
            s.coinRate100k ??
            (s.coinRate100 != null ? Number(s.coinRate100) * 20 : 10000)
        )
      )
    );

    const row = {
      id: 1,
      banner: String(s.banner ?? ""),
      qris_name: String(s.qris_name ?? s.qrisName ?? "GAMEPASS CANDY"),
      qris_image: String(s.qris_image ?? s.qrisImage ?? ""),
      rek: s.rek && typeof s.rek === "object" ? s.rek : {},
      ad_reward: adCoinReward,
      ad_coin_reward: adCoinReward,
      coin_rate_100: Math.max(1, Math.round(coinRate100k / 20)),
      coin_rate_100k: coinRate100k,
      energy_regen_sec: Math.max(
        5,
        Math.min(86400, Number(s.energy_regen_sec ?? s.energyRegenSec ?? 900))
      ),
      daily_coin_cap: Math.max(
        100,
        Math.min(10000000, Number(s.daily_coin_cap ?? s.dailyCoinCap ?? 50000))
      ),
      daily_ad_cap: Math.max(
        1,
        Math.min(1000, Number(s.daily_ad_cap ?? s.dailyAdCap ?? 20))
      ),
      auto_open_sponsor: Boolean(s.auto_open_sponsor ?? s.autoOpenSponsor ?? false),
      wr_card: Math.max(5, Math.min(95, Number(s.wr_card ?? s.wrCard ?? 50))),
      wr_roul: Math.max(5, Math.min(95, Number(s.wr_roul ?? s.wrRoul ?? 48))),
      wr_crash: Math.max(5, Math.min(95, Number(s.wr_crash ?? s.wrCrash ?? 45))),
      high_mult_chance_pct: Math.max(
        0,
        Math.min(40, Number(s.high_mult_chance_pct ?? s.highMultChancePct ?? 6))
      ),
      max_mult: Math.max(2, Math.min(5000, Number(s.max_mult ?? s.maxMult ?? 5000))),
      comm_game_pct: Math.max(0, Math.min(50, Number(s.comm_game_pct ?? s.commGamePct ?? 2))),
      comm_ad_pct: Math.max(0, Math.min(50, Number(s.comm_ad_pct ?? s.commAdPct ?? 10))),
      ref_signup_bonus: Math.max(
        0,
        Number(s.ref_signup_bonus ?? s.refSignupBonus ?? 0)
      ),
      pyramid_pct:
        s.pyramid_pct && typeof s.pyramid_pct === "object"
          ? s.pyramid_pct
          : s.pyramidPct && typeof s.pyramidPct === "object"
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

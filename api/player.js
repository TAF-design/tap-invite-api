import { supabase, isAdminRequest, setCors, normUserKey } from "../lib/supabase.js";

const MAX_OP_CASH_DELTA = 50000000;
const MAX_OP_COINS_DELTA = 5000000;

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    if (req.query.list === "1") {
      if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
      const { data, error } = await supabase
        .from("players")
        .select("user_key, wa, username, cash, coins, total_dep, total_wd, updated_at")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true, players: data || [] });
    }

    const userKey = normUserKey(req.query.userKey);
    if (!userKey) return res.status(400).json({ error: "Missing userKey" });
    const { data, error } = await supabase
      .from("players")
      .select("*")
      .eq("user_key", userKey)
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, player: data || null });
  }

  if (req.method === "POST") {
    const body = req.body || {};
    const action = body.action;

    if (action === "register") {
      const userKey = normUserKey(body.userKey || body.wa);
      if (!userKey) return res.status(400).json({ error: "Invalid WA" });
      const { data: existing } = await supabase
        .from("players")
        .select("user_key")
        .eq("user_key", userKey)
        .maybeSingle();
      if (existing) return res.status(409).json({ error: "Account already registered" });

      const bonus = Math.max(0, Math.floor(Number(body.signupBonus) || 0));
      const wa = userKey.replace(/^wa_/, "");
      const { data, error } = await supabase
        .from("players")
        .insert({
          user_key: userKey,
          wa,
          username: wa,
          pin_salt: String(body.pinSalt || ""),
          pin_hash: String(body.pinHash || ""),
          device_fp: String(body.deviceFp || ""),
          ref_code: String(body.refCode || ""),
          invited_by: String(body.invitedBy || ""),
          cash: bonus,
          coins: 100
        })
        .select()
        .single();
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true, player: data });
    }

    if (action === "sync_wallet") {
      const userKey = normUserKey(body.userKey);
      if (!userKey) return res.status(400).json({ error: "Missing userKey" });
      const ops = Array.isArray(body.ops) ? body.ops.slice(0, 50) : [];

      const { data: pl } = await supabase
        .from("players")
        .select("*")
        .eq("user_key", userKey)
        .maybeSingle();

      let cash = Number((pl && pl.cash) || 0);
      let coins = Number((pl && pl.coins) || 100);
      let refGame = Number((pl && pl.ref_game_bonus) || 0);
      let refAd = Number((pl && pl.ref_ad_bonus) || 0);
      let refPyr = Number((pl && pl.ref_pyramid_bonus) || 0);
      let appliedAny = false;

      for (const op of ops) {
        if (!op || !op.txId) continue;
        const txId = String(op.txId).slice(0, 100);
        const { data: seen } = await supabase
          .from("wallet_tx_log")
          .select("tx_id")
          .eq("tx_id", txId)
          .maybeSingle();
        if (seen) continue;

        const reason = String(op.reason || op.source || "sync");
        let appliedCashDelta = 0;
        let appliedCoinsDelta = 0;

        if (op.inviterRefCode) {
          const bonus = Math.max(0, Math.min(MAX_OP_CASH_DELTA, Math.floor(Number(op.bonusCash) || 0)));
          if (op.source === "game") refGame += bonus;
          else if (op.source === "ad") refAd += bonus;
          else refPyr += bonus;
          appliedCashDelta = bonus;
        } else if (reason === "withdraw_request") {
          // Saldo WD sudah dipotong secara atomik di /api/deposit
          appliedCashDelta = 0;
        } else {
          const cDelta = Math.max(-MAX_OP_CASH_DELTA, Math.min(MAX_OP_CASH_DELTA, Math.floor(Number(op.cashDelta) || 0)));
          const kDelta = Math.max(-MAX_OP_COINS_DELTA, Math.min(MAX_OP_COINS_DELTA, Math.floor(Number(op.coinsDelta) || 0)));
          if (cash + cDelta >= 0) {
            cash += cDelta;
            appliedCashDelta = cDelta;
          }
          if (coins + kDelta >= 0) {
            coins += kDelta;
            appliedCoinsDelta = kDelta;
          }
        }

        const { error: logErr } = await supabase.from("wallet_tx_log").insert({
          tx_id: txId,
          user_key: userKey,
          cash_delta: appliedCashDelta,
          coins_delta: appliedCoinsDelta,
          reason
        });
        if (!logErr) appliedAny = true;
      }

      const { data: updated, error } = await supabase
        .from("players")
        .upsert({
          user_key: userKey,
          wa: userKey.replace(/^wa_/, ""),
          username: (pl && pl.username) || userKey.replace(/^wa_/, ""),
          cash,
          coins,
          ref_game_bonus: refGame,
          ref_ad_bonus: refAd,
          ref_pyramid_bonus: refPyr,
          wallet_version: Number((pl && pl.wallet_version) || 0) + (appliedAny ? 1 : 0),
          updated_at: new Date().toISOString()
        }, { onConflict: "user_key" })
        .select()
        .single();
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ ok: true, cash: updated.cash, coins: updated.coins });
    }

    return res.status(400).json({ error: "Unknown action" });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

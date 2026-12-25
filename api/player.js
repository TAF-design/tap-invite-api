import { supabase, isAdminRequest, setCors } from "../lib/supabase.js";

function normWa(raw = "") {
  let d = String(raw).replace(/\D/g, "");
  if (d.startsWith("62") && d.length > 10) d = "0" + d.slice(2);
  return d;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      if (req.query.list === "1") {
        if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
        const { data, error } = await supabase
          .from("players")
          .select("user_key,wa,username,cash,coins,ads_count,total_dep,total_wd,invited_by,ref_blocked,created_at")
          .order("created_at", { ascending: false })
          .limit(200);
        if (error) return res.status(500).json({ error: error.message });
        return res.json({ players: data || [] });
      }

      const userKey = String(req.query.userKey || "").trim();
      if (!userKey) return res.status(400).json({ error: "userKey required" });

      const [{ data: player }, { data: settings }] = await Promise.all([
        supabase.from("players").select("*").eq("user_key", userKey).maybeSingle(),
        supabase.from("admin_settings").select("*").eq("id", 1).single()
      ]);

      return res.json({ player: player || null, settings: settings || null });
    }

    if (req.method === "POST") {
      const body = req.body || {};
      const action = body.action;

      if (action === "register") {
        const wa = normWa(body.wa);
        const userKey = "wa_" + wa;
        if (wa.length < 6) return res.status(400).json({ error: "WA tidak valid" });

        const { data: existing } = await supabase.from("players").select("user_key").eq("user_key", userKey).maybeSingle();
        if (existing) return res.status(409).json({ error: "Nomor WA sudah terdaftar" });

        const deviceFp = String(body.deviceFp || "").slice(0, 64);
        let refBlocked = false;
        let invitedBy = String(body.invitedBy || "").trim().slice(0, 24);

        if (deviceFp && invitedBy) {
          const { data: sameDev } = await supabase
            .from("players")
            .select("user_key")
            .eq("device_fp", deviceFp)
            .limit(1);
          if (sameDev && sameDev.length > 0) {
            refBlocked = true;
            invitedBy = "";
          }
        }

        const { data: settings } = await supabase.from("admin_settings").select("ref_signup_bonus").eq("id", 1).single();
        const signupBonus = (!refBlocked && invitedBy) ? Number(settings?.ref_signup_bonus || 0) : 0;

        const { data, error } = await supabase.from("players").insert({
          user_key: userKey,
          wa,
          username: wa,
          pin_salt: String(body.pinSalt || ""),
          pin_hash: String(body.pinHash || ""),
          ref_code: String(body.refCode || "GP-" + Math.floor(1000 + Math.random() * 9000)),
          invited_by: invitedBy,
          ref_blocked: refBlocked,
          device_fp: deviceFp,
          cash: signupBonus
        }).select().single();

        if (error) return res.status(500).json({ error: error.message });
        return res.json({ ok: true, player: data });
      }

      if (action === "sync_wallet") {
        const userKey = String(body.userKey || "").trim();
        const ops = Array.isArray(body.ops) ? body.ops.slice(0, 25) : [];
        if (!userKey) return res.status(400).json({ error: "userKey required" });

        let latestCash = null;
        let latestCoins = null;

        for (const op of ops) {
          if (!op || !op.txId) continue;
          if (typeof op.bonusCash === "number") continue; // komisi dihitung di RPC server
          const cashDelta = Math.trunc(Number(op.cashDelta) || 0);
          const coinsDelta = Math.trunc(Number(op.coinsDelta) || 0);
          const reason = String(op.reason || "op").slice(0, 60);

          if (reason === "ad_reward") {
            const { data: pl } = await supabase.from("players").select("last_ad_at,ads_count").eq("user_key", userKey).single();
            const { data: cfg } = await supabase.from("admin_settings").select("ad_cooldown_sec,ad_reward").eq("id", 1).single();
            const cdMs = (Number(cfg?.ad_cooldown_sec || 15)) * 1000;
            const lastMs = pl?.last_ad_at ? new Date(pl.last_ad_at).getTime() : 0;
            if (Date.now() - lastMs < cdMs) continue; // blokir spam iklan
            await supabase.from("players").update({
              last_ad_at: new Date().toISOString(),
              ads_count: Number(pl?.ads_count || 0) + 1
            }).eq("user_key", userKey);
          }

          const { data: rpcRes, error: rpcErr } = await supabase.rpc("apply_wallet_tx", {
            p_tx_id: String(op.txId).slice(0, 80),
            p_user_key: userKey,
            p_cash_delta: cashDelta,
            p_coins_delta: coinsDelta,
            p_reason: reason
          });

          if (rpcErr) {
            if (String(rpcErr.message || "").includes("INSUFFICIENT_BALANCE")) {
              return res.status(409).json({ error: "INSUFFICIENT_BALANCE" });
            }
            return res.status(500).json({ error: rpcErr.message });
          }

          const row = Array.isArray(rpcRes) ? rpcRes[0] : rpcRes;
          if (row) {
            latestCash = Number(row.cash);
            latestCoins = Number(row.coins);
          }
        }

        if (latestCash === null) {
          const { data: pl } = await supabase.from("players").select("cash,coins").eq("user_key", userKey).maybeSingle();
          latestCash = Number(pl?.cash || 0);
          latestCoins = Number(pl?.coins || 0);
        }

        return res.json({ ok: true, cash: latestCash, coins: latestCoins });
      }

      return res.status(400).json({ error: "Unknown action" });
    }

    return res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: e.message || "Server error" });
  }
}

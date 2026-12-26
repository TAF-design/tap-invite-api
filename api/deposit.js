import { supabase, setCors, normUserKey } from "../lib/supabase.js";

const MIN_WD = 50000;
const DAILY_WD_POOL_CAP = 500000;
const WD_DEVICE_COOLDOWN_MS = 60 * 60 * 1000; // 1 jam

function todayWibKey() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const b = req.body || {};
  const userKey = normUserKey(b.userKey || b.user);
  const kind = b.kind === "wd" ? "wd" : "dep";
  const amount = Math.floor(Number(b.amount) || 0);
  const deviceFp = String(b.deviceFp || "").trim().slice(0, 64);
  const dayKey = String(b.dayKey || todayWibKey()).slice(0, 10);

  if (!userKey || amount < 1000) return res.status(400).json({ error: "Invalid request" });

  const payload = {
    kind,
    userKey,
    user: String(b.user || userKey.replace(/^wa_/, "")),
    amount,
    method: String(b.method || "QRIS"),
    ref: String(b.ref || "").slice(0, 80),
    dest: String(b.dest || "").slice(0, 80),
    dayKey,
    deviceFp,
    note: ""
  };

  let prevCash = 0;

  if (kind === "wd") {
    if (amount < MIN_WD) {
      return res.status(400).json({ error: "Minimal WD Rp 50.000" });
    }

    // 1. Cek cooldown deviceFp di tx_queue (abaikan yang ditolak)
    if (deviceFp) {
      const { data: recentFp, error: fpErr } = await supabase
        .from("tx_queue")
        .select("created_at, status, payload")
        .eq("payload->>kind", "wd")
        .eq("payload->>deviceFp", deviceFp)
        .neq("status", "rejected")
        .order("created_at", { ascending: false })
        .limit(1);

      if (fpErr) return res.status(500).json({ error: fpErr.message });

      if (recentFp && recentFp.length > 0) {
        const elapsed = Date.now() - new Date(recentFp[0].created_at).getTime();
        if (elapsed < WD_DEVICE_COOLDOWN_MS) {
          return res.status(429).json({
            error: "WD_DEVICE_COOLDOWN",
            retryAfterSec: Math.ceil((WD_DEVICE_COOLDOWN_MS - elapsed) / 1000)
          });
        }
      }
    }

    // 2. Hitung usedTodayPool dari tx_queue untuk dayKey yang sama
    const { data: dayRows, error: poolErr } = await supabase
      .from("tx_queue")
      .select("status, payload")
      .eq("payload->>kind", "wd")
      .neq("status", "rejected");

    if (poolErr) return res.status(500).json({ error: poolErr.message });

    const usedTodayPool = (dayRows || []).reduce((sum, row) => {
      const p = row.payload || {};
      if (String(p.dayKey || "") !== dayKey) return sum;
      return sum + Math.max(0, Math.floor(Number(p.amount) || 0));
    }, 0);

    if (usedTodayPool + amount > DAILY_WD_POOL_CAP) {
      return res.status(409).json({
        error: "DAILY_WD_POOL_FULL",
        usedTodayPool,
        cap: DAILY_WD_POOL_CAP
      });
    }

    // 3. Cek & potong saldo player secara kondisional
    const { data: pl, error: plErr } = await supabase
      .from("players")
      .select("cash")
      .eq("user_key", userKey)
      .maybeSingle();

    if (plErr) return res.status(500).json({ error: plErr.message });
    prevCash = Number(pl?.cash || 0);
    if (!pl || prevCash < amount) {
      return res.status(400).json({ error: "Insufficient balance" });
    }

    const { data: updatedPl, error: updErr } = await supabase
      .from("players")
      .update({ cash: prevCash - amount, updated_at: new Date().toISOString() })
      .eq("user_key", userKey)
      .gte("cash", amount)
      .select("cash")
      .maybeSingle();

    if (updErr || !updatedPl) {
      return res.status(409).json({ error: "Balance update conflict" });
    }
  }

  const { data, error } = await supabase
    .from("tx_queue")
    .insert({ status: "pending", payload })
    .select()
    .single();

  if (error) {
    if (kind === "wd") {
      await supabase
        .from("players")
        .update({ cash: prevCash, updated_at: new Date().toISOString() })
        .eq("user_key", userKey);
    }
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json({ ok: true, item: data });
}

import { supabase, setCors, normUserKey } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const b = req.body || {};
  const userKey = normUserKey(b.userKey || b.user);
  const kind = b.kind === "wd" ? "wd" : "dep";
  const amount = Math.floor(Number(b.amount) || 0);
  if (!userKey || amount < 1000) return res.status(400).json({ error: "Invalid request" });

  const payload = {
    kind,
    userKey,
    user: String(b.user || userKey.replace(/^wa_/, "")),
    amount,
    method: String(b.method || "QRIS"),
    ref: String(b.ref || "").slice(0, 80),
    dest: String(b.dest || "").slice(0, 80),
    note: ""
  };

  if (kind === "wd") {
    const { data: pl } = await supabase
      .from("players")
      .select("cash")
      .eq("user_key", userKey)
      .maybeSingle();
    if (!pl || Number(pl.cash || 0) < amount) {
      return res.status(400).json({ error: "Insufficient balance" });
    }
    await supabase
      .from("players")
      .update({ cash: Number(pl.cash) - amount, updated_at: new Date().toISOString() })
      .eq("user_key", userKey);
  }

  const { data, error } = await supabase
    .from("tx_queue")
    .insert({ status: "pending", payload })
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  return res.status(200).json({ ok: true, item: data });
}

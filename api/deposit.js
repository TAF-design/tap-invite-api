import { supabase, isAdminRequest, setCors } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).end();

  const b = req.body || {};
  const kind = b.kind === "wd" ? "wd" : "dep";
  const amount = Math.floor(Number(b.amount) || 0);
  const userKey = String(b.userKey || "").trim();
  if (!userKey || amount < 1000) return res.status(400).json({ error: "Data tidak valid" });

  if (kind === "wd") {
    const { data: pl } = await supabase.from("players").select("cash").eq("user_key", userKey).single();
    if (!pl || Number(pl.cash) < amount) return res.status(400).json({ error: "Saldo tidak cukup" });
  }

  const { data, error } = await supabase.from("deposit_withdraw_queue").insert({
    user_key: userKey,
    kind,
    amount,
    method: String(b.method || "QRIS").slice(0, 30),
    ref: String(b.ref || "").slice(0, 80),
    dest: String(b.dest || "").slice(0, 80),
    status: "pending"
  }).select().single();

  if (error) return res.status(500).json({ error: error.message });
  return res.json({ ok: true, item: data });
}

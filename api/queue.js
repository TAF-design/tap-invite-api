import { supabase, isAdminRequest, setCors, normUserKey } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("tx_queue")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, queue: data || [] });
  }

  if (req.method === "POST") {
    if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
    const { action, id, note } = req.body || {};
    if (!id || (action !== "approve" && action !== "reject")) {
      return res.status(400).json({ error: "Invalid action" });
    }

    const { data: row, error: fetchErr } = await supabase
      .from("tx_queue")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !row) return res.status(404).json({ error: "Queue item not found" });

    const p = row.payload && typeof row.payload === "object" ? row.payload : {};
    const userKey = normUserKey(p.userKey || p.user);
    const amount = Math.max(0, Math.floor(Number(p.amount) || 0));
    const nextStatus = action === "approve" ? "approved" : "rejected";
    const nextPayload = Object.assign({}, p, { note: String(note || p.note || "") });

    // Kunci transisi status hanya jika masih pending
    const { data: updated, error: updErr } = await supabase
      .from("tx_queue")
      .update({
        status: nextStatus,
        payload: nextPayload,
        settled_at: new Date().toISOString()
      })
      .eq("id", id)
      .eq("status", "pending")
      .select()
      .single();

    if (updErr) return res.status(500).json({ error: updErr.message });
    if (!updated) return res.status(409).json({ error: "Queue item already settled" });

    if (userKey && amount > 0) {
      const { data: pl } = await supabase
        .from("players")
        .select("cash, reward_cash, total_dep, total_wd, wallet_version")
        .eq("user_key", userKey)
        .maybeSingle();

      if (pl) {
        if (action === "approve" && p.kind === "dep") {
          await supabase
            .from("players")
            .update({
              cash: Number(pl.cash || 0) + amount,
              total_dep: Number(pl.total_dep || 0) + amount,
              wallet_version: Number(pl.wallet_version || 0) + 1,
              updated_at: new Date().toISOString()
            })
            .eq("user_key", userKey);
        } else if (action === "approve" && p.kind === "wd") {
          await supabase
            .from("players")
            .update({
              total_wd: Number(pl.total_wd || 0) + amount,
              updated_at: new Date().toISOString()
            })
            .eq("user_key", userKey);
        } else if (action === "reject" && p.kind === "wd") {
          const nextReward =
            pl.reward_cash != null ? Number(pl.reward_cash || 0) + amount : undefined;
          const patch = {
            cash: Number(pl.cash || 0) + amount,
            wallet_version: Number(pl.wallet_version || 0) + 1,
            updated_at: new Date().toISOString()
          };
          if (nextReward !== undefined) patch.reward_cash = nextReward;
          await supabase
            .from("players")
            .update(patch)
            .eq("user_key", userKey);
        }
      }
    }

    return res.status(200).json({ ok: true, item: updated });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

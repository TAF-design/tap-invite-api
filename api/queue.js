import { supabase, isAdminRequest, setCors } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const { data, error } = await supabase
      .from("deposit_withdraw_queue")
      .select("id,user_key,kind,amount,method,ref,dest,status,note,created_at")
      .order("created_at", { ascending: false })
      .limit(150);
    if (error) return res.status(500).json({ error: error.message });

    const queue = (data || []).map((r) => ({
      id: r.id,
      status: r.status,
      payload: {
        kind: r.kind,
        userKey: r.user_key,
        user: r.user_key.replace(/^wa_/, ""),
        amount: r.amount,
        method: r.method,
        ref: r.ref,
        dest: r.dest,
        note: r.note
      }
    }));
    return res.json({ queue });
  }

  if (req.method === "POST") {
    if (!isAdminRequest(req)) return res.status(401).json({ error: "Unauthorized" });
    const { action, id, note } = req.body || {};
    const { data, error } = await supabase.rpc("review_queue_item", {
      p_id: id,
      p_action: action,
      p_note: String(note || "").slice(0, 120)
    });
    if (error) return res.status(400).json({ error: error.message });
    return res.json({ ok: true, status: data });
  }

  return res.status(405).end();
}

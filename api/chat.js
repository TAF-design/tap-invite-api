import { supabase, setCors, normUserKey } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const room = String(req.query.room || "room_space").slice(0, 40);
    const { data, error } = await supabase
      .from("room_chats")
      .select("id, username, text, ts, created_at")
      .eq("room", room)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) return res.status(500).json({ error: error.message });
    const messages = (data || []).reverse().map((r) => ({
      id: r.id,
      user: r.username,
      text: r.text,
      ts: r.ts
    }));
    return res.status(200).json({ ok: true, messages });
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const room = String(b.room || "room_space").slice(0, 40);
    const text = String(b.text || "").trim().slice(0, 140);
    if (!text) return res.status(400).json({ error: "Empty text" });
    const ts = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    const { data, error } = await supabase
      .from("room_chats")
      .insert({
        room,
        user_key: normUserKey(b.userKey),
        username: String(b.user || "Pemain").slice(0, 32),
        text,
        ts
      })
      .select()
      .single();
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true, message: data });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

import { supabase, isAdminRequest, setCors } from "../lib/supabase.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    const room = String(req.query.room || "room_space").slice(0, 40);
    const { data } = await supabase
      .from("room_chats")
      .select("id,username,text,created_at")
      .eq("room", room)
      .order("id", { ascending: false })
      .limit(40);
    const messages = (data || []).reverse().map((m) => ({
      id: m.id,
      user: m.username,
      text: m.text,
      ts: new Date(m.created_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    }));
    return res.json({ messages });
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const text = String(b.text || "").trim().slice(0, 140);
    if (!text) return res.status(400).json({ error: "Empty message" });
    await supabase.from("room_chats").insert({
      room: String(b.room || "room_space").slice(0, 40),
      user_key: String(b.userKey || "guest").slice(0, 40),
      username: String(b.user || "Pemain").slice(0, 30),
      text
    });
    return res.json({ ok: true });
  }

  return res.status(405).end();
}

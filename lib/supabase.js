import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase = createClient(url || "", key || "", {
  auth: { persistSession: false, autoRefreshToken: false }
});

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function isAdminRequest(req) {
  const headers = (req && req.headers) || {};
  const auth = String(headers.authorization || "");
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const pin = String(headers["x-admin-pin"] || bearer || "").trim();
  const envPin = String(process.env.ADMIN_PIN || "").trim();
  return timingSafeEqualStr(pin, envPin);
}

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin, Authorization");
}

export function normUserKey(raw) {
  const d = String(raw || "").replace(/^wa_/i, "").replace(/\D/g, "");
  const norm = d.indexOf("62") === 0 && d.length > 10 ? "0" + d.slice(2) : d;
  return norm ? "wa_" + norm : "";
}

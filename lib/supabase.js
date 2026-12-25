import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.warn("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
}

export const supabase = createClient(url || "", key || "", {
  auth: { persistSession: false, autoRefreshToken: false }
});

export function isAdminRequest(req) {
  const pin = String(req.headers["x-admin-pin"] || "");
  const envPin = String(process.env.ADMIN_PIN || "");
  return Boolean(envPin && pin && pin === envPin);
}

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin");
}

export function normUserKey(raw) {
  const d = String(raw || "").replace(/^wa_/i, "").replace(/\D/g, "");
  const norm = d.indexOf("62") === 0 && d.length > 10 ? "0" + d.slice(2) : d;
  return norm ? "wa_" + norm : "";
}

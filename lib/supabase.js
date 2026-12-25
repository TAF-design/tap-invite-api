import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false }
});

export function isAdminRequest(req) {
  const pin = req.headers["x-admin-pin"];
  return Boolean(process.env.ADMIN_PIN && pin && pin === process.env.ADMIN_PIN);
}

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,x-admin-pin");
}

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,x-admin-pin"
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders() });
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const kind = body.kind === "wd" ? "wd" : "dep";
    const userKey = String(body.userKey || "").trim();
    const user = String(body.user || userKey.replace(/^wa_/, "")).trim();
    const amount = Math.floor(Number(body.amount) || 0);
    const method = String(body.method || (kind === "dep" ? "QRIS" : "DANA")).slice(0, 24);
    const ref = String(body.ref || "").slice(0, 64);
    const dest = String(body.dest || "").slice(0, 64);

    if (!userKey || amount < 1000) {
      return NextResponse.json(
        { error: "userKey dan nominal minimal Rp 1.000 wajib diisi" },
        { status: 400, headers: corsHeaders() }
      );
    }

    if (kind === "wd") {
      const { data: player } = await supabase
        .from("players")
        .select("cash")
        .eq("user_key", userKey)
        .maybeSingle();

      if (!player || Number(player.cash || 0) < amount) {
        return NextResponse.json(
          { error: "Saldo tidak mencukupi untuk WD" },
          { status: 400, headers: corsHeaders() }
        );
      }
    }

    const id = "q_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    const payload = { kind, userKey, user, amount, method, ref, dest, note: "" };

    const { error } = await supabase.from("queue").insert({
      id,
      status: "pending",
      payload,
      created_at: new Date().toISOString()
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500, headers: corsHeaders() });
    }

    return NextResponse.json({ ok: true, id }, { headers: corsHeaders() });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Server error" },
      { status: 500, headers: corsHeaders() }
    );
  }
}

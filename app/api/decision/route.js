import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,x-admin-pin"
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders() });
}

export async function DELETE(request) {
  const pin = request.headers.get("x-admin-pin");
  if (!process.env.ADMIN_PIN || pin !== process.env.ADMIN_PIN) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders() });
  }

  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get("clearDone") === "1") {
      const { error } = await supabase.from("queue").delete().in("status", ["approved", "rejected"]);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500, headers: corsHeaders() });
      }
      return NextResponse.json({ ok: true }, { headers: corsHeaders() });
    }

    return NextResponse.json({ error: "Bad request" }, { status: 400, headers: corsHeaders() });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Server error" },
      { status: 500, headers: corsHeaders() }
    );
  }
}

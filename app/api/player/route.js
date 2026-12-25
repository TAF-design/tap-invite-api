import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const DEFAULT_CONFIG = {
  commGamePct: 2,
  commAdPct: 10,
  energyRegenSec: 15,
  adReward: 250,
  coinRate100: 500,
  pyramidPct: { tier1: 10, tier2: 4, tier3: 1 }
};

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,x-admin-pin"
  };
}

function clampPct(n, fallback = 0) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(50, v));
}

function normalizeConfig(raw) {
  const cfg = raw && typeof raw === "object" ? raw : {};
  const pyr = cfg.pyramidPct && typeof cfg.pyramidPct === "object" ? cfg.pyramidPct : {};
  return {
    commGamePct: clampPct(cfg.commGamePct, DEFAULT_CONFIG.commGamePct),
    commAdPct: clampPct(cfg.commAdPct, DEFAULT_CONFIG.commAdPct),
    energyRegenSec: Math.max(2, Math.min(3600, Number(cfg.energyRegenSec) || DEFAULT_CONFIG.energyRegenSec)),
    adReward: Math.max(0, Math.min(1000000, Number(cfg.adReward) || DEFAULT_CONFIG.adReward)),
    coinRate100: Math.max(1, Math.min(1000000, Number(cfg.coinRate100) || DEFAULT_CONFIG.coinRate100)),
    pyramidPct: {
      tier1: clampPct(pyr.tier1, DEFAULT_CONFIG.pyramidPct.tier1),
      tier2: clampPct(pyr.tier2, DEFAULT_CONFIG.pyramidPct.tier2),
      tier3: clampPct(pyr.tier3, DEFAULT_CONFIG.pyramidPct.tier3)
    }
  };
}

async function getGlobalConfig() {
  const { data } = await supabase.from("app_config").select("data").eq("id", "global").maybeSingle();
  return normalizeConfig(data?.data);
}

async function saveGlobalConfig(raw) {
  const clean = normalizeConfig(raw);
  await supabase
    .from("app_config")
    .upsert({ id: "global", data: clean, updated_at: new Date().toISOString() });
  return clean;
}

async function getPlayerByKey(userKey) {
  const { data } = await supabase.from("players").select("*").eq("user_key", userKey).maybeSingle();
  return data || null;
}

async function getPlayerByRefCode(refCode) {
  if (!refCode) return null;
  const { data } = await supabase.from("players").select("*").eq("ref_code", refCode).maybeSingle();
  return data || null;
}

function appendTreeMember(tree, tierKey, member) {
  const safe = Object.assign({ tier1: [], tier2: [], tier3: [] }, tree || {});
  const arr = Array.isArray(safe[tierKey]) ? safe[tierKey] : [];
  if (!arr.some((x) => x.userKey === member.userKey)) {
    arr.unshift({ userKey: member.userKey, name: member.name, joinedAt: new Date().toISOString() });
    safe[tierKey] = arr.slice(0, 200);
  }
  return safe;
}

async function distributePyramidCommission({ sourceUserKey, sourceLabel, baseAmount, sourceType, cfg }) {
  const base = Math.max(0, Math.floor(Number(baseAmount) || 0));
  if (base <= 0) return;

  const sourcePlayer = await getPlayerByKey(sourceUserKey);
  if (!sourcePlayer || sourcePlayer.ref_blocked) return;

  const tiers = [
    { key: "tier1", pct: cfg.pyramidPct.tier1 },
    { key: "tier2", pct: cfg.pyramidPct.tier2 },
    { key: "tier3", pct: cfg.pyramidPct.tier3 }
  ];

  let currentRefCode = String(sourcePlayer.invited_by || "").trim();
  const visited = new Set([sourceUserKey]);

  for (let i = 0; i < tiers.length; i++) {
    if (!currentRefCode) break;
    const upline = await getPlayerByRefCode(currentRefCode);
    if (!upline || visited.has(upline.user_key)) break;
    visited.add(upline.user_key);

    const sameDevice =
      Boolean(sourcePlayer.device_fp) &&
      Boolean(upline.device_fp) &&
      sourcePlayer.device_fp === upline.device_fp;

    const pct = tiers[i].pct;
    if (!sameDevice && pct > 0) {
      const bonus = Math.max(1, Math.floor((base * pct) / 100));
      const nextCash = Math.max(0, Number(upline.cash || 0) + bonus);
      const nextPyrBonus = Math.max(0, Number(upline.ref_pyramid_bonus || 0) + bonus);
      const nextAdBonus =
        sourceType === "ad"
          ? Math.max(0, Number(upline.ref_ad_bonus || 0) + bonus)
          : Number(upline.ref_ad_bonus || 0);
      const nextGameBonus =
        sourceType === "game"
          ? Math.max(0, Number(upline.ref_game_bonus || 0) + bonus)
          : Number(upline.ref_game_bonus || 0);

      const refs = Array.isArray(upline.referrals) ? upline.referrals.slice(0, 100) : [];
      refs.unshift({
        name: sourceLabel || sourcePlayer.username || sourcePlayer.wa,
        source: `${tiers[i].key.toUpperCase()} • ${sourceType}`,
        bonus
      });

      const logs = Array.isArray(upline.logs) ? upline.logs.slice(0, 14) : [];
      logs.unshift(`Komisi ${tiers[i].key.toUpperCase()} (${pct}%) +Rp ${bonus.toLocaleString("id-ID")}`);

      await supabase
        .from("players")
        .update({
          cash: nextCash,
          ref_pyramid_bonus: nextPyrBonus,
          ref_ad_bonus: nextAdBonus,
          ref_game_bonus: nextGameBonus,
          referrals: refs,
          logs
        })
        .eq("user_key", upline.user_key);
    }

    currentRefCode = String(upline.invited_by || "").trim();
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders() });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userKey = searchParams.get("userKey");
    const list = searchParams.get("list");

    if (list === "1") {
      const pin = request.headers.get("x-admin-pin");
      if (!process.env.ADMIN_PIN || pin !== process.env.ADMIN_PIN) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders() });
      }
      const { data: players } = await supabase
        .from("players")
        .select("user_key, wa, username, cash, coins, ref_code, invited_by, ref_blocked, device_fp, total_dep, total_wd")
        .order("cash", { ascending: false })
        .limit(200);
      return NextResponse.json({ players: players || [], config: await getGlobalConfig() }, { headers: corsHeaders() });
    }

    if (!userKey) {
      return NextResponse.json({ error: "userKey required" }, { status: 400, headers: corsHeaders() });
    }
    const player = await getPlayerByKey(String(userKey));
    return NextResponse.json({ player, config: await getGlobalConfig() }, { headers: corsHeaders() });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500, headers: corsHeaders() });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "register") {
      const wa = String(body.wa || "").replace(/\D/g, "");
      const userKey = String(body.userKey || `wa_${wa}`);
      const deviceFp = String(body.deviceFp || "").trim();
      const refCode = String(body.refCode || "").trim();
      const invitedByRaw = String(body.invitedBy || "").trim();

      if (!wa || !userKey) {
        return NextResponse.json({ error: "WA wajib diisi" }, { status: 400, headers: corsHeaders() });
      }

      const existing = await getPlayerByKey(userKey);
      if (existing) {
        return NextResponse.json({ error: "Akun WA sudah terdaftar" }, { status: 409, headers: corsHeaders() });
      }

      let refBlocked = false;
      let invitedBy = "";

      if (invitedByRaw && invitedByRaw !== refCode) {
        const inviter = await getPlayerByRefCode(invitedByRaw);
        if (inviter) {
          const sameDeviceAsInviter = Boolean(deviceFp && inviter.device_fp && deviceFp === inviter.device_fp);
          const { count: fpCount } = await supabase
            .from("players")
            .select("user_key", { count: "exact", head: true })
            .eq("device_fp", deviceFp)
            .eq("invited_by", invitedByRaw);

          if (sameDeviceAsInviter || (fpCount || 0) > 0) {
            refBlocked = true;
          } else {
            invitedBy = invitedByRaw;
          }
        }
      }

      const newPlayer = {
        user_key: userKey,
        wa,
        username: wa,
        device_fp: deviceFp,
        pin_salt: String(body.pinSalt || ""),
        pin_hash: String(body.pinHash || ""),
        ref_code: refCode,
        invited_by: invitedBy,
        ref_blocked: refBlocked,
        cash: 0,
        coins: 100,
        referrals: [],
        pyramid_tree: { tier1: [], tier2: [], tier3: [] },
        logs: ["Akun WA terdaftar"]
      };

      const { error } = await supabase.from("players").insert(newPlayer);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500, headers: corsHeaders() });
      }

      if (invitedBy && !refBlocked) {
        const t1 = await getPlayerByRefCode(invitedBy);
        if (t1) {
          await supabase
            .from("players")
            .update({ pyramid_tree: appendTreeMember(t1.pyramid_tree, "tier1", { userKey, name: wa }) })
            .eq("user_key", t1.user_key);

          if (t1.invited_by) {
            const t2 = await getPlayerByRefCode(t1.invited_by);
            if (t2) {
              await supabase
                .from("players")
                .update({ pyramid_tree: appendTreeMember(t2.pyramid_tree, "tier2", { userKey, name: wa }) })
                .eq("user_key", t2.user_key);

              if (t2.invited_by) {
                const t3 = await getPlayerByRefCode(t2.invited_by);
                if (t3) {
                  await supabase
                    .from("players")
                    .update({ pyramid_tree: appendTreeMember(t3.pyramid_tree, "tier3", { userKey, name: wa }) })
                    .eq("user_key", t3.user_key);
                }
              }
            }
          }
        }
      }

      return NextResponse.json({ ok: true, refBlocked, invitedBy }, { headers: corsHeaders() });
    }

    if (action === "sync_wallet") {
      const userKey = String(body.userKey || "");
      const deviceFp = String(body.deviceFp || "");
      const ops = Array.isArray(body.ops) ? body.ops : [];
      if (!userKey) {
        return NextResponse.json({ error: "userKey required" }, { status: 400, headers: corsHeaders() });
      }

      const player = await getPlayerByKey(userKey);
      if (!player) {
        return NextResponse.json({ error: "Player not found" }, { status: 404, headers: corsHeaders() });
      }

      const cfg = await getGlobalConfig();
      let cash = Math.max(0, Number(player.cash || 0));
      let coins = Math.max(0, Number(player.coins || 0));

      for (const op of ops) {
        if (!op || !op.txId) continue;

        const { data: dup } = await supabase
          .from("wallet_tx_ledger")
          .select("tx_id")
          .eq("tx_id", String(op.txId))
          .maybeSingle();
        if (dup) continue;

        if (op.inviterRefCode) {
          const bonusCash = Math.max(0, Math.floor(Number(op.bonusCash) || 0));
          const sourceType = op.source === "ad" ? "ad" : "game";
          const pct = sourceType === "ad" ? cfg.commAdPct : cfg.commGamePct;
          const baseFromBonus = pct > 0 ? Math.round((bonusCash * 100) / pct) : bonusCash;

          await supabase.from("wallet_tx_ledger").insert({
            tx_id: String(op.txId),
            user_key: userKey,
            device_fp: deviceFp,
            reason: `ref_${sourceType}`,
            cash_delta: 0,
            coins_delta: 0
          });

          await distributePyramidCommission({
            sourceUserKey: userKey,
            sourceLabel: player.username || player.wa,
            baseAmount: baseFromBonus,
            sourceType,
            cfg
          });
          continue;
        }

        const cashDelta = Math.floor(Number(op.cashDelta) || 0);
        const coinsDelta = Math.floor(Number(op.coinsDelta) || 0);
        if (cash + cashDelta < 0 || coins + coinsDelta < 0) continue;

        cash += cashDelta;
        coins += coinsDelta;

        await supabase.from("wallet_tx_ledger").insert({
          tx_id: String(op.txId),
          user_key: userKey,
          device_fp: deviceFp,
          reason: String(op.reason || "wallet_op"),
          cash_delta: cashDelta,
          coins_delta: coinsDelta
        });
      }

      const nextVersion = Math.max(
        Number(player.wallet_version || 0),
        Number(ops?.[ops.length - 1]?.version || 0)
      );
      await supabase
        .from("players")
        .update({ cash, coins, device_fp: deviceFp || player.device_fp, wallet_version: nextVersion })
        .eq("user_key", userKey);

      return NextResponse.json({ ok: true, cash, coins, config: cfg }, { headers: corsHeaders() });
    }

    if (action === "admin_decision") {
      const pin = request.headers.get("x-admin-pin");
      if (!process.env.ADMIN_PIN || pin !== process.env.ADMIN_PIN) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders() });
      }

      const id = String(body.id || "");
      const status = body.status === "approved" ? "approved" : "rejected";
      const note = String(body.note || "").slice(0, 80);

      if (body.config) {
        await saveGlobalConfig(body.config);
      }

      const { data: queueRow } = await supabase.from("queue").select("*").eq("id", id).maybeSingle();
      if (!queueRow) {
        return NextResponse.json({ error: "Queue item not found" }, { status: 404, headers: corsHeaders() });
      }

      const payload = queueRow.payload && typeof queueRow.payload === "object" ? queueRow.payload : {};
      payload.note = note;

      await supabase.from("queue").update({ status, payload }).eq("id", id);

      const userKey = String(payload.userKey || "");
      const amount = Math.max(0, Math.floor(Number(payload.amount) || 0));
      const player = userKey ? await getPlayerByKey(userKey) : null;

      if (player && queueRow.status === "pending" && status === "approved") {
        if (payload.kind === "dep") {
          await supabase
            .from("players")
            .update({
              cash: Number(player.cash || 0) + amount,
              total_dep: Number(player.total_dep || 0) + amount
            })
            .eq("user_key", userKey);
        } else if (payload.kind === "wd") {
          await supabase
            .from("players")
            .update({
              cash: Math.max(0, Number(player.cash || 0) - amount),
              total_wd: Number(player.total_wd || 0) + amount
            })
            .eq("user_key", userKey);
        }
      }

      return NextResponse.json({ ok: true, status }, { headers: corsHeaders() });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400, headers: corsHeaders() });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500, headers: corsHeaders() });
  }
}

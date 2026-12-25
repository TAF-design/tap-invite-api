import { getSupabaseConfig, jsonWithCors, optionsCors } from '@/lib/supabase';

function normalizeWa(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('62') && d.length > 10) d = '0' + d.slice(2);
  return d;
}

export async function OPTIONS() {
  return optionsCors();
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const adminPin = process.env.ADMIN_PIN;
    const providedPin = request.headers.get('x-admin-pin');
    const listAll = searchParams.get('list') === '1';

    if (listAll) {
      if (adminPin && providedPin !== adminPin) {
        return jsonWithCors({ error: 'Unauthorized' }, 401);
      }
      const { url, headers } = getSupabaseConfig();
      const res = await fetch(
        `${url}/rest/v1/players?select=user_key,wa,ref_code,invited_by,cash,coins,total_dep,total_wd,ref_game_bonus,ref_ad_bonus,referrals,updated_at&order=updated_at.desc&limit=200`,
        { method: 'GET', headers, cache: 'no-store' }
      );
      const rows = await res.json();
      if (!res.ok) return jsonWithCors({ error: rows }, res.status);
      return jsonWithCors({ players: Array.isArray(rows) ? rows : [] }, 200);
    }

    const userKey = String(searchParams.get('userKey') || '').trim();
    if (!userKey) return jsonWithCors({ error: 'userKey required' }, 400);

    const { url, headers } = getSupabaseConfig();
    const res = await fetch(
      `${url}/rest/v1/players?user_key=eq.${encodeURIComponent(userKey)}&select=user_key,wa,ref_code,invited_by,cash,coins,total_dep,total_wd,ref_game_bonus,ref_ad_bonus,referrals,logs`,
      { method: 'GET', headers, cache: 'no-store' }
    );
    const rows = await res.json();
    if (!res.ok) return jsonWithCors({ error: rows }, res.status);
    return jsonWithCors({ player: Array.isArray(rows) && rows[0] ? rows[0] : null }, 200);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const action = body?.action;
    const { url, headers } = getSupabaseConfig();
    const dbHeaders = Object.assign({}, headers, { Prefer: 'return=representation,resolution=merge-duplicates' });

    if (action === 'register') {
      const wa = normalizeWa(body.wa);
      const userKey = 'wa_' + wa;
      if (wa.length < 6) return jsonWithCors({ error: 'Invalid WA' }, 400);

      const existingRes = await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(userKey)}&select=user_key`, { headers, cache: 'no-store' });
      const existing = await existingRes.json();
      if (Array.isArray(existing) && existing.length > 0) {
        return jsonWithCors({ error: 'WA already registered' }, 409);
      }

      const refCode = String(body.refCode || '').trim() || ('GP-' + Math.floor(1000 + Math.random() * 9000));
      const invitedBy = String(body.invitedBy || '').trim();
      const signupBonus = Math.max(0, Math.min(50000, Number(body.signupBonus) || 0));

      const insertRes = await fetch(`${url}/rest/v1/players`, {
        method: 'POST',
        headers: dbHeaders,
        body: JSON.stringify([{
          user_key: userKey,
          wa,
          pin_salt: String(body.pinSalt || ''),
          pin_hash: String(body.pinHash || ''),
          ref_code: refCode,
          invited_by: invitedBy,
          cash: invitedBy ? signupBonus : 0,
          coins: 100,
          referrals: [],
          logs: ['Akun WA terdaftar']
        }])
      });
      const created = await insertRes.json();
      if (!insertRes.ok) return jsonWithCors({ error: created }, insertRes.status);

      if (invitedBy) {
        const invRes = await fetch(`${url}/rest/v1/players?ref_code=eq.${encodeURIComponent(invitedBy)}&select=user_key,cash,referrals`, { headers, cache: 'no-store' });
        const invRows = await invRes.json();
        if (Array.isArray(invRows) && invRows[0]) {
          const inv = invRows[0];
          const nextRefs = [{ name: 'WA ' + wa, source: 'Daftar', bonus: signupBonus }].concat(Array.isArray(inv.referrals) ? inv.referrals : []).slice(0, 50);
          await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(inv.user_key)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({
              cash: Number(inv.cash || 0) + signupBonus,
              referrals: nextRefs,
              updated_at: new Date().toISOString()
            })
          });
        }
      }

      return jsonWithCors({ player: created?.[0] ?? null }, 200);
    }

    if (action === 'sync_wallet') {
      const userKey = String(body.userKey || '').trim();
      if (!userKey || userKey === 'guest') return jsonWithCors({ error: 'Invalid userKey' }, 400);
      const patch = {
        coins: Math.max(0, Number(body.coins) || 0),
        updated_at: new Date().toISOString()
      };
      if (body.cash !== undefined) patch.cash = Math.max(0, Number(body.cash) || 0);
      if (Array.isArray(body.logs)) patch.logs = body.logs.slice(0, 15);
      const res = await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(userKey)}`, {
        method: 'PATCH',
        headers: dbHeaders,
        body: JSON.stringify(patch)
      });
      const updated = await res.json();
      if (!res.ok) return jsonWithCors({ error: updated }, res.status);
      return jsonWithCors({ player: updated?.[0] ?? null }, 200);
    }

    if (action === 'admin_decision') {
      const adminPin = process.env.ADMIN_PIN;
      const providedPin = request.headers.get('x-admin-pin');
      if (adminPin && providedPin !== adminPin) {
        return jsonWithCors({ error: 'Unauthorized' }, 401);
      }

      const id = String(body.id || '').trim();
      const status = body.status === 'approved' ? 'approved' : 'rejected';
      const note = String(body.note || '').slice(0, 60);

      const qRes = await fetch(`${url}/rest/v1/queue?id=eq.${encodeURIComponent(id)}&select=id,status,payload`, { headers, cache: 'no-store' });
      const qRows = await qRes.json();
      const row = Array.isArray(qRows) ? qRows[0] : null;
      if (!row) return jsonWithCors({ error: 'Queue item not found' }, 404);
      if (row.status !== 'pending') return jsonWithCors({ error: 'Already processed' }, 409);

      const payload = typeof row.payload === 'object' && row.payload ? row.payload : {};
      const nextPayload = Object.assign({}, payload, { note });
      delete nextPayload.uiStatus;

      const patchQ = await fetch(`${url}/rest/v1/queue?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: dbHeaders,
        body: JSON.stringify({ status, payload: nextPayload })
      });
      if (!patchQ.ok) {
        const errData = await patchQ.json().catch(() => ({}));
        return jsonWithCors({ error: errData }, patchQ.status);
      }

      const targetKey = String(payload.userKey || '');
      const amount = Math.max(0, Number(payload.amount) || 0);
      const kind = payload.kind === 'wd' ? 'wd' : 'dep';

      if (targetKey && targetKey !== 'guest') {
        const pRes = await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(targetKey)}&select=*`, { headers, cache: 'no-store' });
        const pRows = await pRes.json();
        const player = Array.isArray(pRows) ? pRows[0] : null;
        if (player) {
          let cash = Number(player.cash || 0);
          let totalDep = Number(player.total_dep || 0);
          let totalWd = Number(player.total_wd || 0);
          let refGameBonus = Number(player.ref_game_bonus || 0);
          let refs = Array.isArray(player.referrals) ? player.referrals.slice() : [];
          const logs = Array.isArray(player.logs) ? player.logs.slice() : [];

          if (status === 'approved') {
            if (kind === 'dep') {
              cash += amount;
              totalDep += amount;
              logs.unshift('ACC Depo Rp ' + amount.toLocaleString('id-ID'));

              if (player.invited_by) {
                const commPct = Math.max(0, Math.min(50, Number(body.commGamePct) || 2));
                const comm = Math.floor(amount * (commPct / 100));
                if (comm > 0) {
                  const invRes = await fetch(`${url}/rest/v1/players?ref_code=eq.${encodeURIComponent(player.invited_by)}&select=user_key,cash,ref_game_bonus,referrals`, { headers, cache: 'no-store' });
                  const invRows = await invRes.json();
                  if (Array.isArray(invRows) && invRows[0]) {
                    const inv = invRows[0];
                    const nextRefs = [{ name: 'WA ' + player.wa, source: 'Depo', bonus: comm }].concat(Array.isArray(inv.referrals) ? inv.referrals : []).slice(0, 50);
                    await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(inv.user_key)}`, {
                      method: 'PATCH',
                      headers,
                      body: JSON.stringify({
                        cash: Number(inv.cash || 0) + comm,
                        ref_game_bonus: Number(inv.ref_game_bonus || 0) + comm,
                        referrals: nextRefs,
                        updated_at: new Date().toISOString()
                      })
                    });
                  }
                }
              }
            } else {
              totalWd += amount;
              logs.unshift('ACC WD Rp ' + amount.toLocaleString('id-ID'));
            }
          } else if (kind === 'wd') {
            cash += amount;
            logs.unshift('WD Ditolak +Rp ' + amount.toLocaleString('id-ID'));
          }

          await fetch(`${url}/rest/v1/players?user_key=eq.${encodeURIComponent(targetKey)}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({
              cash,
              total_dep: totalDep,
              total_wd: totalWd,
              ref_game_bonus: refGameBonus,
              referrals: refs,
              logs: logs.slice(0, 15),
              updated_at: new Date().toISOString()
            })
          });
        }
      }

      return jsonWithCors({ ok: true, status }, 200);
    }

    return jsonWithCors({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

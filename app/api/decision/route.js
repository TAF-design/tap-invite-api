import { getSupabaseConfig, jsonWithCors, optionsCors } from '@/lib/supabase';

export async function OPTIONS() {
  return optionsCors();
}

export async function POST(request) {
  try {
    const adminPin = process.env.ADMIN_PIN;
    const providedPin = request.headers.get('x-admin-pin');

    if (adminPin && providedPin !== adminPin) {
      return jsonWithCors({ error: 'Unauthorized: invalid admin PIN' }, 401);
    }

    const body = await request.json();
    const { id, status, note } = body || {};

    if (!id || !status) {
      return jsonWithCors({ error: 'id and status are required' }, 400);
    }

    const { url, headers } = getSupabaseConfig();
    const encodedId = encodeURIComponent(id);

    const getRes = await fetch(`${url}/rest/v1/queue?id=eq.${encodedId}&select=payload`, {
      method: 'GET',
      headers,
    });
    const existingRows = await getRes.json().catch(function () { return []; });
    const prevPayload =
      Array.isArray(existingRows) && existingRows[0] && typeof existingRows[0].payload === 'object'
        ? existingRows[0].payload
        : {};

    const nextPayload = Object.assign({}, prevPayload);
    delete nextPayload.uiStatus;
    if (note !== undefined) nextPayload.note = note;

    const response = await fetch(`${url}/rest/v1/queue?id=eq.${encodedId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        status,
        payload: nextPayload,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return jsonWithCors({ error: data }, response.status);
    }

    return jsonWithCors({ decision: data?.[0] ?? null }, 200);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

export async function DELETE(request) {
  try {
    const adminPin = process.env.ADMIN_PIN;
    const providedPin = request.headers.get('x-admin-pin');

    if (adminPin && providedPin !== adminPin) {
      return jsonWithCors({ error: 'Unauthorized: invalid admin PIN' }, 401);
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const clearDone = searchParams.get('clearDone') === '1';

    const { url, headers } = getSupabaseConfig();
    let endpoint = `${url}/rest/v1/queue?status=neq.pending`;

    if (id) {
      endpoint = `${url}/rest/v1/queue?id=eq.${encodeURIComponent(id)}`;
    } else if (!clearDone) {
      return jsonWithCors({ error: 'id or clearDone=1 is required' }, 400);
    }

    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers,
    });

    if (!response.ok) {
      const data = await response.json().catch(function () { return {}; });
      return jsonWithCors({ error: data }, response.status);
    }

    return jsonWithCors({ deleted: true }, 200);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

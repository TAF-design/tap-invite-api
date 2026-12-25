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
    const patchPayload = {
      status,
      ...(note !== undefined ? { payload: { note } } : {}),
    };

    const response = await fetch(
      `${url}/rest/v1/queue?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify(patchPayload),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return jsonWithCors({ error: data }, response.status);
    }

    return jsonWithCors({ decision: data?.[0] ?? null }, 200);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

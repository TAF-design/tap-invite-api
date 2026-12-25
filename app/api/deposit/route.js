import { getSupabaseConfig, jsonWithCors, optionsCors } from '@/lib/supabase';

export async function OPTIONS() {
  return optionsCors();
}

export async function POST(request) {
  try {
    const body = await request.json();
    const payload = body && typeof body === 'object' ? body : {};

    const { url, headers } = getSupabaseConfig();
    const insertRow = {
      status: 'pending',
      payload,
    };

    const response = await fetch(`${url}/rest/v1/queue`, {
      method: 'POST',
      headers,
      body: JSON.stringify(insertRow),
    });

    const data = await response.json();
    if (!response.ok) {
      return jsonWithCors({ error: data }, response.status);
    }

    return jsonWithCors({ deposit: data?.[0] ?? null }, 201);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

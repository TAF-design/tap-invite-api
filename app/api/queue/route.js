import { getSupabaseConfig, jsonWithCors, optionsCors } from '@/lib/supabase';

export async function OPTIONS() {
  return optionsCors();
}

export async function GET() {
  try {
    const { url, headers } = getSupabaseConfig();
    const response = await fetch(`${url}/rest/v1/queue?select=*&order=created_at.desc`, {
      headers,
    });

    const data = await response.json();
    if (!response.ok) {
      return jsonWithCors({ error: data }, response.status);
    }

    return jsonWithCors({ queue: data }, 200);
  } catch (err) {
    return jsonWithCors({ error: err.message }, 500);
  }
}

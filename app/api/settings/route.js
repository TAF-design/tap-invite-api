import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET() {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('game_settings')
      .select('id, maintenance, min_deposit, max_deposit, house_edge, updated_at')
      .eq('id', 1)
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req) {
  try {
    const adminKey = req.headers.get('x-admin-key');
    const expectedKey = process.env.ADMIN_PIN || process.env.ADMIN_API_KEY;
    if (!adminKey || !expectedKey || adminKey !== expectedKey) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const payload = {
      ...(typeof body.maintenance === 'boolean' && { maintenance: body.maintenance }),
      ...(typeof body.min_deposit === 'number' && { min_deposit: body.min_deposit }),
      ...(typeof body.max_deposit === 'number' && { max_deposit: body.max_deposit }),
      ...(typeof body.house_edge === 'number' && { house_edge: body.house_edge }),
      updated_at: new Date().toISOString(),
    };

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('game_settings')
      .update(payload)
      .eq('id', 1)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ settings: data });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

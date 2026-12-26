import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode') || 'crash';

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('match_queue')
      .select('id, user_id, mode, bet_amount, status, created_at')
      .eq('mode', mode)
      .eq('status', 'waiting')
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ queue: data, count: data.length });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const { userId, mode = 'crash', betAmount } = await req.json();
    const amount = Number(betAmount);

    if (!userId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Data antrean tidak valid' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Potong saldo secara atomik lewat RPC di Postgres agar tidak race condition
    const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc('reserve_bet_balance', {
      p_user_id: userId,
      p_amount: amount,
    });

    if (rpcError) {
      return NextResponse.json({ error: rpcError.message }, { status: 400 });
    }

    const { data: entry, error } = await supabaseAdmin
      .from('match_queue')
      .insert({
        user_id: userId,
        mode,
        bet_amount: amount,
        status: 'waiting',
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ queueEntry: entry, balance: rpcResult }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

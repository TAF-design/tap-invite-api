import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'userId wajib diisi' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    let { data: player, error } = await supabaseAdmin
      .from('players')
      .select('id, username, balance, xp, referral_code, created_at')
      .eq('id', userId)
      .single();

    if (error && error.code === 'PGRST116') {
      const inserted = await supabaseAdmin
        .from('players')
        .insert({
          id: userId,
          username: `player_${userId.slice(0, 6)}`,
          balance: 0,
          xp: 0,
        })
        .select()
        .single();

      player = inserted.data;
      error = inserted.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ player });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

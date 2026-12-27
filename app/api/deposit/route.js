import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

const ALLOWED_METHODS = ['QRIS', 'SEABANK', 'DANA', 'BCA', 'SHOPEEPAY'];

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || searchParams.get('userKey');

    if (!userId) {
      return NextResponse.json({ error: 'userId wajib diisi' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('deposits')
      .select('id, reference_code, method, amount, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deposits: data });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const userId = body.userId || body.userKey || body.user;
    const normalizedMethod = String(body.method || '').toUpperCase();
    const numericAmount = Number(body.amount);

    if (!userId || !ALLOWED_METHODS.includes(normalizedMethod)) {
      return NextResponse.json({ error: 'Data user atau metode pembayaran tidak valid' }, { status: 400 });
    }

    if (!Number.isFinite(numericAmount) || numericAmount < 1000) {
      return NextResponse.json({ error: 'Nominal deposit minimal 1000' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Cek batas min/max dari settings
    const { data: settings } = await supabaseAdmin
      .from('game_settings')
      .select('maintenance, min_deposit, max_deposit')
      .eq('id', 1)
      .single();

    if (settings?.maintenance) {
      return NextResponse.json({ error: 'Sistem sedang maintenance' }, { status: 503 });
    }
    if (settings?.min_deposit && numericAmount < settings.min_deposit) {
      return NextResponse.json({ error: `Minimal deposit ${settings.min_deposit}` }, { status: 400 });
    }
    if (settings?.max_deposit && numericAmount > settings.max_deposit) {
      return NextResponse.json({ error: `Maksimal deposit ${settings.max_deposit}` }, { status: 400 });
    }

    const referenceCode = `DEP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data: deposit, error } = await supabaseAdmin
      .from('deposits')
      .insert({
        user_id: userId,
        reference_code: referenceCode,
        method: normalizedMethod,
        amount: numericAmount,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deposit }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { getSupabaseAdmin, normUserKey } from '@/lib/supabase';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const room = String(searchParams.get('room') || 'room_space').slice(0, 40);

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('room_chats')
      .select('id, username, text, ts, created_at')
      .eq('room', room)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const messages = (data || []).reverse().map((r) => ({
      id: r.id,
      user: r.username,
      text: r.text,
      ts: r.ts,
    }));

    return NextResponse.json({ ok: true, messages });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const room = String(body.room || 'room_space').slice(0, 40);
    const text = String(body.text || '').trim().slice(0, 140);
    const userKey = normUserKey(body.userKey || body.userId);

    if (!text) {
      return NextResponse.json({ error: 'Empty text' }, { status: 400 });
    }

    const ts = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('room_chats')
      .insert({
        room,
        user_key: userKey || null,
        username: String(body.user || 'Pemain').slice(0, 32),
        text,
        ts,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, message: data }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

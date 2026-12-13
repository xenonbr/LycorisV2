import { NextResponse } from 'next/server';
import { clearSupporterSessionCookie } from '@/lib/supporterAuth';

export const dynamic = 'force-dynamic';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  clearSupporterSessionCookie(res);
  return res;
}

import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth/session';
import { toHttpResponse } from '@/lib/http/handle-error';

export async function POST(): Promise<NextResponse> {
  try {
    await clearSessionCookie();
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return toHttpResponse(error);
  }
}

import { NextResponse } from 'next/server';
import { getLoginService } from '@/infrastructure/container';
import { setSessionCookie, signSessionToken } from '@/lib/auth/session';
import { parseJsonBody, toHttpResponse } from '@/lib/http/handle-error';
import { loginSchema } from '@/lib/validation/auth.schemas';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await parseJsonBody(request);
    const input = loginSchema.parse(body);

    const { user } = await getLoginService().execute(input);
    const token = await signSessionToken({ userId: user.id, role: user.role });
    await setSessionCookie(token);

    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return toHttpResponse(error);
  }
}

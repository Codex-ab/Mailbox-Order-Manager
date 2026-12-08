import { NextResponse } from 'next/server';
import { getGetOrderService } from '@/infrastructure/container';
import { requireUser } from '@/lib/auth/guards';
import { toHttpResponse } from '@/lib/http/handle-error';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { id } = await context.params;

    const order = await getGetOrderService().execute({
      orderId: id,
      actor: user,
    });

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    return toHttpResponse(error);
  }
}

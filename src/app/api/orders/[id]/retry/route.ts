import { NextResponse } from 'next/server';
import { getRetryOrderService } from '@/infrastructure/container';
import { requireRole } from '@/lib/auth/guards';
import {
  parseOptionalJsonBody,
  toHttpResponse,
} from '@/lib/http/handle-error';
import { retryOrderSchema } from '@/lib/validation/order.schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const admin = await requireRole('ADMIN');
    const { id } = await context.params;

    const body = await parseOptionalJsonBody(request);
    const input = retryOrderSchema.parse(body);

    const result = await getRetryOrderService().execute({
      orderId: id,
      adminId: admin.id,
      reason: input.reason,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toHttpResponse(error);
  }
}

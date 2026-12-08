import { NextResponse } from 'next/server';
import {
  getCreateOrderService,
  getListOrdersService,
} from '@/infrastructure/container';
import { requireRole, requireUser } from '@/lib/auth/guards';
import { parseJsonBody, toHttpResponse } from '@/lib/http/handle-error';
import {
  createOrderSchema,
  idempotencyKeySchema,
  listOrdersQuerySchema,
} from '@/lib/validation/order.schemas';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const customer = await requireRole('CUSTOMER');
    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers.get('Idempotency-Key') ?? undefined,
    );

    const body = await parseJsonBody(request);
    const input = createOrderSchema.parse(body);

    const result = await getCreateOrderService().execute({
      customerId: customer.id,
      domain: input.domain,
      provider: input.provider,
      mailboxCount: input.mailboxCount,
      idempotencyKey,
    });

    if (result.created) {
      return NextResponse.json({ order: result.order }, { status: 201 });
    }

    return NextResponse.json(
      { order: result.order },
      {
        status: 200,
        headers: { 'Idempotent-Replayed': 'true' },
      },
    );
  } catch (error) {
    return toHttpResponse(error);
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(request.url);

    const query = listOrdersQuerySchema.parse({
      status: searchParams.get('status') || undefined,
      provider: searchParams.get('provider') || undefined,
      page: searchParams.get('page') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
    });

    const result = await getListOrdersService().execute({
      actor: user,
      status: query.status,
      provider: query.provider,
      page: query.page,
      pageSize: query.pageSize,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toHttpResponse(error);
  }
}

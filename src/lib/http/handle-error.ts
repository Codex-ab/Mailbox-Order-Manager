import { NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import {
  ConcurrentModificationError,
  IdempotencyKeyReusedError,
  InvalidOrderRuleError,
  InvalidTransitionError,
  OrderNotFoundError,
  UnauthorizedTransitionError,
} from '@/domain/order/order.errors';
import {
  AppError,
  ForbiddenError,
  UnauthorizedError,
} from '@/domain/shared/errors';

export class InvalidJsonError extends AppError {
  constructor() {
    super('INVALID_JSON', 'Request body must be valid JSON');
  }
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new InvalidJsonError();
  }
}

export async function parseOptionalJsonBody(
  request: Request,
): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new InvalidJsonError();
  }
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status },
  );
}

export function toHttpResponse(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return errorResponse(
      400,
      'VALIDATION_ERROR',
      'Invalid request parameters',
      z.flattenError(error),
    );
  }

  if (error instanceof InvalidJsonError || error instanceof InvalidOrderRuleError) {
    return errorResponse(400, error.code, error.message);
  }

  if (error instanceof UnauthorizedError) {
    return errorResponse(401, error.code, error.message);
  }

  if (
    error instanceof ForbiddenError ||
    error instanceof UnauthorizedTransitionError
  ) {
    return errorResponse(403, error.code, error.message);
  }

  if (error instanceof OrderNotFoundError) {
    return errorResponse(404, error.code, error.message);
  }

  if (
    error instanceof IdempotencyKeyReusedError ||
    error instanceof ConcurrentModificationError ||
    error instanceof InvalidTransitionError
  ) {
    return errorResponse(409, error.code, error.message);
  }

  if (error instanceof AppError) {
    return errorResponse(400, error.code, error.message);
  }

  console.error('Unhandled API error:', error);
  return errorResponse(
    500,
    'INTERNAL_SERVER_ERROR',
    'An unexpected error occurred',
  );
}

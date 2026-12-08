import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/lib/auth/session';

function homePathForRole(role: 'CUSTOMER' | 'ADMIN'): string {
  return role === 'ADMIN' ? '/admin/orders' : '/customer/orders';
}

export default async function proxy(req: NextRequest): Promise<NextResponse> {
  const path = req.nextUrl.pathname;
  const isCustomerRoute = path === '/customer' || path.startsWith('/customer/');
  const isAdminRoute = path === '/admin' || path.startsWith('/admin/');
  const isLoginRoute = path === '/login';

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if ((isCustomerRoute || isAdminRoute) && !session) {
    return NextResponse.redirect(new URL('/login', req.nextUrl));
  }

  if (session) {
    if (isCustomerRoute && session.role !== 'CUSTOMER') {
      return NextResponse.redirect(
        new URL(homePathForRole(session.role), req.nextUrl),
      );
    }

    if (isAdminRoute && session.role !== 'ADMIN') {
      return NextResponse.redirect(
        new URL(homePathForRole(session.role), req.nextUrl),
      );
    }

    if (isLoginRoute) {
      return NextResponse.redirect(
        new URL(homePathForRole(session.role), req.nextUrl),
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|.*\\.png$).*)'],
};

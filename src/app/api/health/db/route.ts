import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db/mongoose';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public liveness probe. It only reports whether the database is reachable:
 * no database name, ready state, timestamps, or configuration details are
 * exposed to unauthenticated callers, and every failure looks the same.
 */
export async function GET() {
  try {
    const conn = await connectToDatabase();

    if (conn.connection.readyState !== 1) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    if (conn.connection.db) {
      await conn.connection.db.admin().ping();
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

import { NextResponse } from 'next/server';
import {
  connectToDatabase,
  getMongooseReadyState,
  pingDatabase,
} from '@/lib/db/mongoose';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public liveness probe. It only reports whether the database is reachable:
 * no database name, ready state, timestamps, or configuration details are
 * exposed to unauthenticated callers, and every failure looks the same.
 */
export async function GET() {
  try {
    await connectToDatabase();

    if (getMongooseReadyState() !== 1) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    const healthy = await pingDatabase();
    if (!healthy) {
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}

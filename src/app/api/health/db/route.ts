import { NextResponse } from 'next/server';
import { ServerEnvConfigError } from '@/config/serverEnv';
import { connectToDatabase } from '@/lib/db/mongoose';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const conn = await connectToDatabase();
    const readyState = conn.connection.readyState;

    if (readyState !== 1) {
      return NextResponse.json(
        {
          ok: false,
          status: 'disconnected',
          message: 'MongoDB connection is not ready.',
        },
        { status: 503 }
      );
    }

    if (conn.connection.db) {
      await conn.connection.db.admin().ping();
    }

    const databaseName =
      conn.connection.db?.databaseName || conn.connection.name || 'unknown';

    return NextResponse.json(
      {
        ok: true,
        status: 'connected',
        database: databaseName,
        readyState,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof ServerEnvConfigError) {
      return NextResponse.json(
        {
          ok: false,
          status: 'misconfigured',
          message: 'Database configuration is missing or invalid.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        status: 'disconnected',
        message: 'Unable to connect to MongoDB database.',
      },
      { status: 503 }
    );
  }
}

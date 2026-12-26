/**
 * Next.js server bootstrap hook.
 *
 * Pre-warms the cached MongoDB connection once outside any React Server
 * Component render context so first-hit requests (such as `StorefrontLayout`'s
 * server-verified admin check) reuse an already-open connection without
 * triggering cold-start latency or Next.js dev-mode Flight IO serialization of
 * `Mongoose.connect`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    if (!process.env.MONGODB_URI) return;

    const { connectToDatabase } = await import('@/lib/db/mongoose');
    try {
      await connectToDatabase();
    } catch {
      // Routes handle connection retries explicitly; never crash server startup.
    }
  }
}

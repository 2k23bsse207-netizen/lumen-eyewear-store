import { z } from 'zod';

/**
 * Server-Only Environment Configuration & Validation.
 *
 * Reads private credentials exclusively from `process.env` on the server
 * and rejects accidental browser usage or leaking secret values in errors.
 */

const serverEnvSchema = z.object({
  MONGODB_URI: z
    .string({ error: 'MONGODB_URI environment variable is required.' })
    .trim()
    .min(1, 'MONGODB_URI environment variable is required.')
    .refine(
      (value) =>
        value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://'
    ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class ServerEnvConfigError extends Error {
  constructor(message = 'Server environment configuration is invalid.') {
    super(message);
    this.name = 'ServerEnvConfigError';
  }
}

export function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new ServerEnvConfigError(
      'Server environment variables cannot be accessed in the browser.'
    );
  }
}

export function validateServerEnv(
  env: Record<string, string | undefined> = process.env
): ServerEnv {
  assertServerRuntime();

  const parsed = serverEnvSchema.safeParse({
    MONGODB_URI: env.MONGODB_URI,
  });

  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ||
      'Database configuration is missing or invalid.';
    throw new ServerEnvConfigError(firstIssue);
  }

  return parsed.data;
}

export function getServerEnv(): ServerEnv {
  return validateServerEnv(process.env);
}

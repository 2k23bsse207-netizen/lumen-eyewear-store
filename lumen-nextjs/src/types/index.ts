export type MigrationPhaseStatus = 'ready' | 'pending';

export interface ProviderHydrationState {
  hasHydrated: boolean;
}

export interface DemoSessionPlaceholder {
  isAuthenticated: boolean;
  email: string | null;
}

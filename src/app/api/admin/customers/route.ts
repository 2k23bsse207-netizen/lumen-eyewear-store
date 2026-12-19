import {
  createDefaultAdminCustomerDeps,
  makeAdminListCustomersHandler,
} from '@/lib/api/adminCustomerService';
import { mongoAdminCustomerStore } from '@/lib/db/adminCustomerStore';

export const dynamic = 'force-dynamic';

export const GET = makeAdminListCustomersHandler(
  createDefaultAdminCustomerDeps(mongoAdminCustomerStore)
);

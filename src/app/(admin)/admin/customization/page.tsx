import type { Metadata } from 'next';
import { AdminCustomizationClient } from '@/components/admin/AdminCustomizationClient';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';

export const metadata: Metadata = {
  title: 'Admin Customization | Lumen Eyewear',
  description:
    'Manage lens usage options, tints, materials, coatings, polarization, add-ons, engraving, and quick-select packages.',
};

export default async function AdminCustomizationPage() {
  await assertAdminPageAccess();
  return <AdminCustomizationClient />;
}

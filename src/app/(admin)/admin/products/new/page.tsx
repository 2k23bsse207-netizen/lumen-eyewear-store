import type { Metadata } from 'next';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';
import { ProductEditorPageClient } from '@/components/admin/product-editor/ProductEditorPageClient';

export const metadata: Metadata = {
  title: 'New Product | Lumen Eyewear Admin',
  description: 'Create a new eyewear product with variants and media.',
};

export default async function AdminNewProductPage() {
  await assertAdminPageAccess();
  return <ProductEditorPageClient productId={null} />;
}

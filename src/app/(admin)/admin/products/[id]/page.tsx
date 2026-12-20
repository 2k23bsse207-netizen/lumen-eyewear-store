import type { Metadata } from 'next';
import { assertAdminPageAccess } from '@/lib/adminPageAuth';
import { ProductEditorPageClient } from '@/components/admin/product-editor/ProductEditorPageClient';

export const metadata: Metadata = {
  title: 'Edit Product | Lumen Eyewear Admin',
  description: 'Edit eyewear details, frame-color variants, and image galleries.',
};

interface AdminEditProductPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminEditProductPage({
  params,
}: AdminEditProductPageProps) {
  await assertAdminPageAccess();
  const { id } = await params;
  return <ProductEditorPageClient productId={decodeURIComponent(id)} />;
}

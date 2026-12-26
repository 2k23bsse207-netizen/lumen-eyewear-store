import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUSTOMIZATION_GROUP_META } from '@/lib/adminCustomizationShared';

const ROOT = process.cwd();

function readSrc(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

describe('Admin sidebar layout consistency & customization UI safeguards', () => {
  it('wraps every admin page client inside AdminGuardLayout without duplicate sidebars', () => {
    const adminClients = [
      'src/components/admin/AdminDashboardClient.tsx',
      'src/components/admin/AdminProductsClient.tsx',
      'src/components/admin/product-editor/ProductEditorPageClient.tsx',
      'src/components/admin/AdminCustomizationClient.tsx',
      'src/components/admin/AdminInventoryClient.tsx',
      'src/components/admin/AdminOrdersClient.tsx',
      'src/components/admin/AdminCustomersClient.tsx',
    ];

    for (const relPath of adminClients) {
      const content = readSrc(relPath);
      assert.match(
        content,
        /import\s+\{\s*AdminGuardLayout\s*\}\s+from\s+'@\/components\/admin\/AdminGuardLayout'/,
        `${relPath} must import AdminGuardLayout`
      );
      assert.match(
        content,
        /<AdminGuardLayout>[\s\S]*<\/AdminGuardLayout>/,
        `${relPath} must render inside <AdminGuardLayout>`
      );
      assert.doesNotMatch(
        content,
        /AdminLayout\s/,
        `${relPath} should not instantiate AdminLayout directly (use AdminGuardLayout)`
      );
    }
  });

  it('keeps server-side assertAdminPageAccess on customization and inventory routes', () => {
    const customizationPage = readSrc('src/app/(admin)/admin/customization/page.tsx');
    const inventoryPage = readSrc('src/app/(admin)/admin/inventory/page.tsx');

    assert.match(customizationPage, /await\s+assertAdminPageAccess\(\)/);
    assert.match(inventoryPage, /await\s+assertAdminPageAccess\(\)/);
  });

  it('maps customization and inventory routes in AdminLayout and AdminGuardLayout', () => {
    const layout = readSrc('src/components/admin/AdminLayout.tsx');
    const guard = readSrc('src/components/admin/AdminGuardLayout.tsx');

    assert.match(layout, /id:\s*'customization'[\s\S]*href:\s*'\/admin\/customization'/);
    assert.match(layout, /id:\s*'inventory'[\s\S]*href:\s*'\/admin\/inventory'/);
    assert.match(guard, /pathname\.startsWith\('\/admin\/customization'\)\)\s*return\s*'customization'/);
    assert.match(guard, /pathname\.startsWith\('\/admin\/inventory'\)\)\s*return\s*'inventory'/);
    assert.match(guard, /activeTab === 'customization'\s*\?\s*'Customization'/);
    assert.match(guard, /activeTab === 'inventory'\s*\?\s*'Inventory'/);
  });

  it('gates AdminInventoryClient queries on admin hydration and auth', () => {
    const inventory = readSrc('src/components/admin/AdminInventoryClient.tsx');
    assert.match(inventory, /useAdmin\(\)/);
    assert.match(
      inventory,
      /useAdminInventoryQuery\(\s*queryParams,\s*hasHydrated && isAdminAuthenticated\s*\)/
    );
    assert.match(
      inventory,
      /activeView === 'movements' && hasHydrated && isAdminAuthenticated/
    );
  });

  it('keeps CreateOptionModal polarization pricing synced and strips legacy lens-type upcharge', () => {
    const modal = readSrc('src/components/admin/customization/CreateOptionModal.tsx');
    assert.match(modal, /if\s*\(group === 'polarization'\)/);
    assert.match(modal, /defaultUpcharge/);
    assert.match(modal, /if\s*\(group === 'lens-type'\)/);
    assert.match(modal, /polarizedUpcharge/);
  });

  it('exposes all 8 customization groups, scope filter, cross-group search, and draft sync', () => {
    assert.deepEqual(
      CUSTOMIZATION_GROUP_META.map((g) => g.id),
      [
        'usage',
        'lens-type',
        'lens-index',
        'coating',
        'polarization',
        'addon',
        'engraving',
        'quick-select',
      ]
    );

    const client = readSrc('src/components/admin/AdminCustomizationClient.tsx');
    assert.match(client, /role="tablist"/);
    assert.match(client, /CUSTOMIZATION_GROUP_META\.map/);
    assert.match(client, /Filter by availability scope/);
    assert.match(client, /Show all groups/);
    assert.match(client, /otherGroupMatches/);
    assert.match(client, /if\s*\(!isExpanded\)\s*\{\s*setDraft\(buildDraftFromOption\(option\)\)/);
    assert.match(client, /onNavigateGroup=\{handleNavigateGroup\}/);
  });

  it('exposes engraving defaultColorHex color picker, Polarization tab jump, and rule filtering', () => {
    const fields = readSrc('src/components/admin/customization/OptionGroupFields.tsx');
    const compat = readSrc('src/components/admin/customization/OptionCompatibilityEditor.tsx');
    const preview = readSrc('src/components/admin/customization/OptionCustomerPreview.tsx');

    assert.match(fields, /Pick default engraving color/);
    assert.match(fields, /not in your allowed colors list/);
    assert.match(fields, /Open Polarization tab/);
    assert.match(compat, /Filter compatibility options/);
    assert.match(preview, /Default color:/);
  });
});

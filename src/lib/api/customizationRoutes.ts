import { apiHandler, apiOk, ApiError } from '@/lib/api/response';
import { parseSlugParam } from '@/lib/api/catalogQuery';
import {
  buildProductCustomizationPayload,
  loadCustomizationCatalog,
  type CustomizationCatalog,
} from '@/lib/api/customizationResolver';
import { mongoCatalog, type CatalogSource } from '@/lib/db/catalog';

export interface ProductCustomizationRouteDeps {
  catalogSource?: CatalogSource;
  loadCatalog?: () => Promise<CustomizationCatalog>;
}

/**
 * Returns the active, scope-filtered, displayOrder-sorted DB customization
 * options for an active product so PDP, Quick View, and Customizer stay consistent.
 */
export function createProductCustomizationHandler(
  deps: ProductCustomizationRouteDeps = {}
): (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response> {
  const catalogSource = deps.catalogSource ?? mongoCatalog;
  const loadCatalog = deps.loadCatalog ?? (() => loadCustomizationCatalog());

  return apiHandler(
    async (_request: Request, context: { params: Promise<{ slug: string }> }) => {
      const { slug } = await context.params;
      const normalizedSlug = parseSlugParam(slug);

      const [product, catalog] = await Promise.all([
        catalogSource.getProductBySlug(normalizedSlug),
        loadCatalog(),
      ]);

      if (!product) {
        throw new ApiError('Product not found.', 404);
      }

      const payload = buildProductCustomizationPayload(catalog, product);
      const response = apiOk(payload);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }
  );
}

import { Types } from 'mongoose';
import { ApiError } from '@/lib/api/response';
import { connectToDatabase } from '@/lib/db/mongoose';
import { ProductModel } from '@/models/Product';
import { UserModel } from '@/models/User';
import type { ToggleFavoriteResult } from '@/lib/cartShared';

export interface WishlistStore {
  listFavorites(userId: string): Promise<string[]>;
  toggleFavorite(userId: string, productId: string): Promise<ToggleFavoriteResult>;
  mergeFavorites(userId: string, productIds: string[]): Promise<string[]>;
}

async function resolveActiveProductByIdOrSourceId(
  rawId: string
): Promise<{ _id: Types.ObjectId; publicId: string } | null> {
  const trimmed = rawId.trim();
  if (!trimmed) return null;

  const orFilters: Array<Record<string, unknown>> = [{ sourceId: trimmed }];
  if (Types.ObjectId.isValid(trimmed)) {
    orFilters.push({ _id: new Types.ObjectId(trimmed) });
  }

  const product = await ProductModel.findOne({
    status: 'active',
    $or: orFilters,
  })
    .select('_id sourceId')
    .lean();

  if (!product) return null;
  return {
    _id: new Types.ObjectId(String(product._id)),
    publicId: product.sourceId ?? String(product._id),
  };
}

async function resolveActiveProductsBatch(
  rawIds: string[]
): Promise<Array<{ _id: Types.ObjectId; publicId: string }>> {
  const trimmedIds = Array.from(new Set(rawIds.map((id) => id.trim()).filter(Boolean)));
  if (trimmedIds.length === 0) return [];

  const objectIds = trimmedIds
    .filter((id) => Types.ObjectId.isValid(id))
    .map((id) => new Types.ObjectId(id));

  const orFilters: Array<Record<string, unknown>> = [{ sourceId: { $in: trimmedIds } }];
  if (objectIds.length > 0) {
    orFilters.push({ _id: { $in: objectIds } });
  }

  const docs = await ProductModel.find({
    status: 'active',
    $or: orFilters,
  })
    .select('_id sourceId')
    .lean();

  return docs.map((doc) => ({
    _id: new Types.ObjectId(String(doc._id)),
    publicId: doc.sourceId ?? String(doc._id),
  }));
}

async function resolveFavoritePublicIds(
  wishlistObjectIds: Array<Types.ObjectId | string>
): Promise<string[]> {
  if (wishlistObjectIds.length === 0) return [];

  const uniqueObjIds = Array.from(
    new Set(wishlistObjectIds.map((id) => String(id)).filter((id) => Types.ObjectId.isValid(id)))
  ).map((id) => new Types.ObjectId(id));

  if (uniqueObjIds.length === 0) return [];

  const products = await ProductModel.find({
    _id: { $in: uniqueObjIds },
    status: 'active',
  })
    .select('_id sourceId')
    .lean();

  const publicIdByObjId = new Map<string, string>();
  for (const product of products) {
    publicIdByObjId.set(
      String(product._id),
      product.sourceId ?? String(product._id)
    );
  }

  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const rawId of wishlistObjectIds) {
    const publicId = publicIdByObjId.get(String(rawId));
    if (publicId && !seen.has(publicId)) {
      seen.add(publicId);
      ordered.push(publicId);
    }
  }
  return ordered;
}

export const mongoWishlistStore: WishlistStore = {
  async listFavorites(userId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) {
      throw new ApiError('Authentication required.', 401);
    }
    const user = await UserModel.findById(userId)
      .select('wishlistProductIds status')
      .lean();
    if (!user || user.status !== 'active') {
      throw new ApiError('Authentication required.', 401);
    }
    return resolveFavoritePublicIds(user.wishlistProductIds ?? []);
  },

  async toggleFavorite(userId, productId) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) {
      throw new ApiError('Authentication required.', 401);
    }

    const product = await resolveActiveProductByIdOrSourceId(productId);
    if (!product) {
      throw new ApiError('Product not found.', 404);
    }

    const user = await UserModel.findById(userId);
    if (!user || user.status !== 'active') {
      throw new ApiError('Authentication required.', 401);
    }

    const targetIdStr = String(product._id);
    const exists = (user.wishlistProductIds ?? []).some(
      (id) => String(id) === targetIdStr
    );

    if (exists) {
      user.wishlistProductIds = user.wishlistProductIds.filter(
        (id) => String(id) !== targetIdStr
      );
    } else {
      user.wishlistProductIds.push(product._id);
    }

    await user.save();
    const favorites = await resolveFavoritePublicIds(user.wishlistProductIds);

    return {
      productId: product.publicId,
      isFavorite: !exists,
      favorites,
    };
  },

  async mergeFavorites(userId, productIds) {
    await connectToDatabase();
    if (!Types.ObjectId.isValid(userId)) {
      throw new ApiError('Authentication required.', 401);
    }

    const user = await UserModel.findById(userId);
    if (!user || user.status !== 'active') {
      throw new ApiError('Authentication required.', 401);
    }

    const matchedProducts = await resolveActiveProductsBatch(productIds);
    if (matchedProducts.length > 0) {
      const existingSet = new Set(
        (user.wishlistProductIds ?? []).map((id) => String(id))
      );
      let changed = false;
      for (const prod of matchedProducts) {
        const objIdStr = String(prod._id);
        if (!existingSet.has(objIdStr)) {
          user.wishlistProductIds.push(prod._id);
          existingSet.add(objIdStr);
          changed = true;
        }
      }
      if (changed) {
        await user.save();
      }
    }

    return resolveFavoritePublicIds(user.wishlistProductIds);
  },
};

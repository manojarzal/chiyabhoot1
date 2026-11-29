import { randomUUID } from "node:crypto";
import { get, put } from "@vercel/blob";

const extensionsByType = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);

const productImagePathPattern = /^product-images\/[a-f0-9-]+\.(?:jpg|png|webp|avif)$/i;

export const MAX_PRODUCT_IMAGE_SIZE = 8 * 1024 * 1024;

export function isSupportedProductImageType(contentType) {
  return extensionsByType.has(contentType);
}

export function isProductImagePath(pathname) {
  return typeof pathname === "string" && productImagePathPattern.test(pathname);
}

export function productImageUrl(pathname) {
  return `/api/product-image?pathname=${encodeURIComponent(pathname)}`;
}

export async function storeProductImage(file, contentType) {
  const extension = extensionsByType.get(contentType);
  if (!extension) throw new Error("Unsupported image type.");

  const pathname = `product-images/${randomUUID()}.${extension}`;
  const blob = await put(pathname, file, {
    access: "private",
    addRandomSuffix: false,
    contentType,
  });

  return blob.pathname;
}

export async function getProductImage(pathname, ifNoneMatch) {
  if (!isProductImagePath(pathname)) return null;

  return get(pathname, {
    access: "private",
    ifNoneMatch: ifNoneMatch || undefined,
  });
}

import { defineHandler } from "nitro";
import { isValidAdminToken } from "../../../server/admin-auth.js";
import {
  isSupportedProductImageType,
  MAX_PRODUCT_IMAGE_SIZE,
  productImageUrl,
  storeProductImage,
} from "../../../server/product-images.js";

function jsonResponse(payload, status) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export default defineHandler(async (event) => {
  const authorization = event.req.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!isValidAdminToken(token)) {
    return jsonResponse({ error: "Admin authorization is required." }, 401);
  }

  const contentLength = Number(event.req.headers.get("content-length") || 0);
  if (contentLength > MAX_PRODUCT_IMAGE_SIZE + 64 * 1024) {
    return jsonResponse({ error: "Image must be 8 MB or smaller." }, 413);
  }

  let formData;
  try {
    formData = await event.req.formData();
  } catch {
    return jsonResponse({ error: "Expected multipart/form-data." }, 400);
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return jsonResponse({ error: "No photo file provided." }, 400);
  }

  if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
    return jsonResponse({ error: "Image must be 8 MB or smaller." }, 413);
  }

  if (!isSupportedProductImageType(file.type)) {
    return jsonResponse({ error: "Use a JPEG, PNG, WebP, or AVIF image." }, 415);
  }

  try {
    const pathname = await storeProductImage(file, file.type);
    return jsonResponse({ pathname, url: productImageUrl(pathname) }, 200);
  } catch {
    return jsonResponse({ error: "Unable to store the product image." }, 500);
  }
});

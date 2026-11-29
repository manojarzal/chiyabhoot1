import { defineHandler } from "nitro";
import { getProductImage } from "../../../server/product-images.js";

export default defineHandler(async (event) => {
  const pathname = new URL(event.req.url).searchParams.get("pathname");

  try {
    const result = await getProductImage(pathname, event.req.headers.get("if-none-match"));
    if (!result) {
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const headers = {
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: result.blob.etag,
      "Content-Type": result.blob.contentType,
      "X-Content-Type-Options": "nosniff",
    };

    if (result.statusCode === 304) {
      return new Response(null, { status: 304, headers });
    }

    return new Response(result.stream, { headers });
  } catch {
    return new Response("Unable to load product image.", {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
});

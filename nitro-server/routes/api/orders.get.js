import { defineHandler } from "nitro";
import { isValidAdminToken } from "../../../server/admin-auth.js";
import { getStoredOrders } from "../../../server/order-store.js";

export default defineHandler(async (event) => {
  const authorization = event.req.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!isValidAdminToken(token)) {
    return Response.json({ error: "Admin authorization is required." }, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const orders = await getStoredOrders();
    return Response.json({ orders }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Unable to read orders." }, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
});

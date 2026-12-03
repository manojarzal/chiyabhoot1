import { defineHandler } from "nitro";
import { isValidAdminToken } from "../../../server/admin-auth.js";
import { markStoredOrderPaid } from "../../../server/order-store.js";

export default defineHandler(async (event) => {
  const authorization = event.req.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!isValidAdminToken(token)) {
    return Response.json({ error: "Admin authorization is required." }, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  let body;
  try {
    body = await event.req.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const orderId = typeof body?.id === "string" ? body.id.trim() : "";
  if (!orderId || orderId.length > 200 || body?.paid !== true) {
    return Response.json({ error: "A valid order ID and paid: true are required." }, { status: 400 });
  }

  try {
    const order = await markStoredOrderPaid(orderId);
    if (!order) {
      return Response.json({ error: "Order not found." }, { status: 404 });
    }

    return Response.json({ message: "Order marked as paid.", order }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Unable to update order payment status." }, { status: 500 });
  }
});

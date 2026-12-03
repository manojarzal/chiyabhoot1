import { defineHandler } from "nitro";
import { isValidAdminToken } from "../../../server/admin-auth.js";
import { deleteUnpaidStoredOrder } from "../../../server/order-store.js";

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
  if (!orderId || orderId.length > 200) {
    return Response.json({ error: "A valid order ID is required." }, { status: 400 });
  }

  try {
    const deleted = await deleteUnpaidStoredOrder(orderId);
    if (!deleted) {
      return Response.json({
        error: "Only unpaid orders can be deleted; this order may already be paid or missing.",
      }, { status: 409 });
    }

    return Response.json({ message: "Unpaid order deleted." }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Unable to delete order." }, { status: 500 });
  }
});

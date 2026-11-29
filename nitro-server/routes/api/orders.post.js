import { randomUUID } from "node:crypto";
import { defineHandler } from "nitro";
import menuData from "../../../server/data/menu.json" with { type: "json" };
import { createStoredOrder } from "../../../server/order-store.js";
import { buildWhatsAppMessage, forwardOrderToWebhook } from "../../../server/order-delivery.js";

function boundedText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function resolveOrderItems(requestedItems) {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0 || requestedItems.length > 30) {
    throw new Error("Select between 1 and 30 menu items.");
  }

  return requestedItems.map((requested) => {
    const quantity = Number(requested?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 25) {
      throw new Error("Each item quantity must be between 1 and 25.");
    }

    const day = menuData.menuDays.find((candidate) => candidate.id === requested.dayId);
    const menuItem = day?.items.find((candidate) => candidate.id === requested.id);
    if (!day || !menuItem) throw new Error("One or more selected menu items are unavailable.");

    const price = Number(menuItem.price);
    return {
      ...menuItem,
      dayId: day.id,
      dayLabel: day.dayLabel,
      date: day.date,
      note: day.note,
      quantity,
      lineTotal: price * quantity,
    };
  });
}

export default defineHandler(async (event) => {
  let body;
  try {
    body = await event.req.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const customer = {
    customerName: boundedText(body?.customer?.customerName, 120),
    phone: boundedText(body?.customer?.phone, 40),
    office: boundedText(body?.customer?.office, 120),
    pickupTime: boundedText(body?.customer?.pickupTime, 80),
    note: boundedText(body?.customer?.note, 500),
    paymentMethod: body?.customer?.paymentMethod === "online" ? "online" : "cash",
  };

  if (!customer.customerName || !customer.phone) {
    return Response.json({ error: "Customer name and phone are required." }, { status: 400 });
  }

  let items;
  try {
    items = resolveOrderItems(body?.items);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 400 });
  }

  const total = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const order = {
    id: `order-${randomUUID()}`,
    createdAt: new Date().toISOString(),
    customer,
    items,
    total,
  };

  const message = buildWhatsAppMessage({ customer, items, total, settings: menuData.settings });
  let webhookResult = { delivered: false, reason: "Webhook URL not configured." };

  try {
    webhookResult = await forwardOrderToWebhook({
      whatsappNumber: menuData.settings.whatsAppNumber,
      message,
      order,
    }, menuData.settings.webhookUrl);
  } catch (error) {
    webhookResult = {
      delivered: false,
      reason: error instanceof Error ? error.message : "Webhook failed.",
    };
  }

  try {
    await createStoredOrder(order);
    return Response.json({
      message: webhookResult.delivered
        ? "Order sent to the restaurant WhatsApp workflow."
        : `Order saved successfully. ${webhookResult.reason}`,
      order,
      webhook: webhookResult,
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Unable to save order right now." }, { status: 500 });
  }
});

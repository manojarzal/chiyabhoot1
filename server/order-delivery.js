export function buildWhatsAppMessage({ customer, items, total, settings }) {
  const lines = [
    "New Bhancha 6 order",
    `Name: ${customer.customerName}`,
    `Phone: ${customer.phone}`,
    `Office/Pickup: ${customer.office || "Not provided"}`,
    `Pickup time: ${customer.pickupTime || settings.pickupWindow}`,
    `Payment: ${customer.paymentMethod === "online" ? "Online payment" : "Cash on pickup"}`,
    "Items:",
    ...items.map((item) => `- ${item.quantity} x ${item.name} (${item.dayLabel}) = Rs ${item.lineTotal}`),
    `Total: Rs ${total}`,
    `Note: ${customer.note || "No note"}`,
  ];

  return lines.join("\n");
}

export async function forwardOrderToWebhook(payload, webhookUrl) {
  if (!webhookUrl) {
    return { delivered: false, reason: "Webhook URL not configured." };
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Webhook returned ${response.status}.`);
  }

  return { delivered: true };
}

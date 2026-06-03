import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import formidable from "formidable";
import { createUser, verifyUserPassword, createOrder, getAllOrders } from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const menuFilePath = path.join(projectRoot, "server", "data", "menu.json");
const distDir = path.join(projectRoot, "dist");
const adminPasscode = process.env.ADMIN_PASSCODE || "bhancha6-admin";
const port = Number(process.env.PORT || 8787);
const uploadDir = path.join(projectRoot, "server", "uploads");

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  response.end(JSON.stringify(payload));
}

async function readJson(filePath) {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function parseRequestBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk.toString();
    });

    request.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON payload."));
      }
    });

    request.on("error", reject);
  });
}

function buildWhatsAppMessage({ customer, items, total, settings }) {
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

async function forwardOrderToWebhook(payload, webhookUrl) {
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

function serveFile(response, filePath) {
  const extension = path.extname(filePath);
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
  };

  response.writeHead(200, {
    "Content-Type": contentTypes[extension] || "application/octet-stream",
  });

  createReadStream(filePath).pipe(response);
}

const server = createServer(async (request, response) => {
  try {
    if (!request.url) {
      sendJson(response, 400, { error: "Invalid request." });
      return;
    }

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      response.end();
      return;
    }

    const url = new URL(request.url, `http://${request.headers.host}`);

    if (request.method === "GET" && url.pathname === "/api/menu") {
      const menuData = await readJson(menuFilePath);
      sendJson(response, 200, menuData);
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/orders") {
      const body = await parseRequestBody(request);
      const menuData = await readJson(menuFilePath);

      if (!body.customer?.customerName || !body.customer?.phone || !body.items?.length) {
        sendJson(response, 400, { error: "Customer name, phone, and selected items are required." });
        return;
      }

      const orderRecord = {
        id: `order-${Date.now()}`,
        createdAt: new Date().toISOString(),
        customer: body.customer,
        items: body.items,
        total: body.total,
      };

      const message = buildWhatsAppMessage({
        customer: body.customer,
        items: body.items,
        total: body.total,
        settings: menuData.settings,
      });

      let webhookResult = { delivered: false, reason: "Webhook URL not configured." };

      try {
        webhookResult = await forwardOrderToWebhook(
          {
            whatsappNumber: menuData.settings.whatsAppNumber,
            message,
            order: orderRecord,
          },
          menuData.settings.webhookUrl,
        );
      } catch (error) {
        webhookResult = {
          delivered: false,
          reason: error instanceof Error ? error.message : "Webhook failed.",
        };
      }

      await createOrder(orderRecord);

      sendJson(response, 200, {
        message: webhookResult.delivered
          ? "Order sent to the restaurant WhatsApp workflow."
          : `Order saved locally. ${webhookResult.reason}`,
        order: orderRecord,
        webhook: webhookResult,
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/orders") {
      try {
        const orders = await getAllOrders();
        sendJson(response, 200, { orders });
      } catch (err) {
        sendJson(response, 500, { error: "Unable to read orders." });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/login") {
      const body = await parseRequestBody(request);

      // Admin login
      if (body.username === "admin" && body.passcode === adminPasscode) {
        sendJson(response, 200, {
          email: "admin",
          isAdmin: true,
          token: `admin-token-${Date.now()}`,
        });
        return;
      }

      if (body.email && body.password) {
        const user = verifyUserPassword(body.email, body.password);
        if (!user) {
          sendJson(response, 401, { error: "Invalid email or password." });
          return;
        }

        sendJson(response, 200, {
          email: user.email,
          isAdmin: !!user.isAdmin,
          token: `user-token-${Date.now()}`,
        });
        return;
      }

      sendJson(response, 401, { error: "Invalid email/username or password." });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/signup") {
      const body = await parseRequestBody(request);

      if (!body.email || !body.password) {
        sendJson(response, 400, { error: "Email and password are required." });
        return;
      }

      try {
        await createUser({ email: body.email, password: body.password, isAdmin: false });
        sendJson(response, 200, {
          message: "Signup successful. You can now log in.",
          email: body.email,
        });
      } catch (error) {
        sendJson(response, 409, { error: getApiErrorMessage(error, "Unable to register user.") });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/upload-photo") {
      if (!request.headers["content-type"]?.includes("multipart/form-data")) {
        sendJson(response, 400, { error: "Expected multipart/form-data." });
        return;
      }

      await mkdir(uploadDir, { recursive: true });

      const form = formidable({
        uploadDir,
        keepExtensions: true,
        maxFileSize: 20 * 1024 * 1024,
      });

      const { files } = await new Promise((resolve, reject) => {
        form.parse(request, (err, fields, filesResult) => {
          if (err) {
            reject(err);
          } else {
            resolve({ files: filesResult });
          }
        });
      });

      const uploadedFile = Array.isArray(files.photo) ? files.photo[0] : files.photo;
      if (!uploadedFile) {
        sendJson(response, 400, { error: "No photo file provided." });
        return;
      }

      const savedPath = uploadedFile.filepath || uploadedFile.path;
      const filename = path.basename(savedPath);
      sendJson(response, 200, { url: `/uploads/${filename}` });
      return;
    }

    if (request.method === "PUT" && url.pathname === "/api/admin/menu") {
      const body = await parseRequestBody(request);

      if (body.passcode !== adminPasscode) {
        sendJson(response, 401, { error: "Incorrect admin passcode." });
        return;
      }

      if (!Array.isArray(body.menuDays) || !body.settings) {
        sendJson(response, 400, { error: "Menu days and settings are required." });
        return;
      }

      const normalizedMenu = {
        settings: {
          restaurantName: body.settings.restaurantName || "Bhancha 6",
          location: body.settings.location || "Sanepa, Lalitpur, Nepal",
          pickupWindow: body.settings.pickupWindow || "11:30 AM - 3:00 PM",
          whatsAppNumber: body.settings.whatsAppNumber || "",
          webhookUrl: body.settings.webhookUrl || "",
        },
        menuDays: body.menuDays.map((day) => ({
          id: day.id,
          dayLabel: day.dayLabel,
          date: day.date,
          note: day.note,
          items: day.items.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            price: Number(item.price) || 0,
            photo: item.photo || "",
          })),
        })),
      };

      await writeJson(menuFilePath, normalizedMenu);
      sendJson(response, 200, {
        message: "Menu, contact info, and webhook settings updated.",
        ...normalizedMenu,
      });
      return;
    }

    if (url.pathname.startsWith("/uploads/")) {
      const assetPath = path.join(uploadDir, url.pathname.replace(/^\/uploads\//, ""));
      if (existsSync(assetPath) && !assetPath.endsWith(path.sep)) {
        serveFile(response, assetPath);
        return;
      }
      sendJson(response, 404, { error: "Upload not found." });
      return;
    }

    if (existsSync(distDir)) {
      const requestedPath = path.join(distDir, url.pathname === "/" ? "index.html" : url.pathname);

      if (existsSync(requestedPath) && !requestedPath.endsWith(path.sep)) {
        serveFile(response, requestedPath);
        return;
      }

      serveFile(response, path.join(distDir, "index.html"));
      return;
    }

    sendJson(response, 404, { error: "Not found." });
  } catch (error) {
    sendJson(response, 500, {
      error: error instanceof Error ? error.message : "Server error.",
    });
  }
});

server.listen(port, () => {
  console.log(`Bhancha 6 server running at http://localhost:${port}`);
});

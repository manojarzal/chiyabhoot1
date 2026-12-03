import { createServer } from "node:http";
import { readFile, writeFile, mkdir, unlink } from "node:fs/promises";
import { existsSync, createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";
import formidable from "formidable";
import { createUser, verifyUserPassword } from "./db.js";
import { createStoredOrder, deleteUnpaidStoredOrder, getStoredOrders, markStoredOrderPaid } from "./order-store.js";
import { createAdminToken, isValidAdminToken } from "./admin-auth.js";
import { buildWhatsAppMessage, forwardOrderToWebhook } from "./order-delivery.js";
import { getStoredMenu, saveStoredMenu } from "./menu-store.js";
import { normalizeMenuContent } from "./menu-content.js";
import {
  getProductImage,
  isSupportedProductImageType,
  MAX_PRODUCT_IMAGE_SIZE,
  productImageUrl,
  storeProductImage,
} from "./product-images.js";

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
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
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
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      response.end();
      return;
    }

    const url = new URL(request.url, `http://${request.headers.host}`);

    if (request.method === "GET" && url.pathname === "/api/menu") {
      const fallbackMenu = await readJson(menuFilePath);
      const menuData = await getStoredMenu(fallbackMenu);
      sendJson(response, 200, menuData);
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/orders") {
      const body = await parseRequestBody(request);
      const fallbackMenu = await readJson(menuFilePath);
      const menuData = await getStoredMenu(fallbackMenu);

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

      await createStoredOrder(orderRecord);

      sendJson(response, 200, {
        message: webhookResult.delivered
          ? "Order sent to the restaurant WhatsApp workflow."
          : `Order saved successfully. ${webhookResult.reason}`,
        order: orderRecord,
        webhook: webhookResult,
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/orders") {
      const authorization = request.headers.authorization || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!isValidAdminToken(token)) {
        sendJson(response, 401, { error: "Admin authorization is required." });
        return;
      }

      try {
        const orders = await getStoredOrders();
        sendJson(response, 200, { orders });
      } catch {
        sendJson(response, 500, { error: "Unable to read orders." });
      }
      return;
    }

    if ((request.method === "PATCH" || request.method === "DELETE") && url.pathname === "/api/orders") {
      const authorization = request.headers.authorization || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!isValidAdminToken(token)) {
        sendJson(response, 401, { error: "Admin authorization is required." });
        return;
      }

      let body;
      try {
        body = await parseRequestBody(request);
      } catch {
        sendJson(response, 400, { error: "Invalid request body." });
        return;
      }

      const orderId = typeof body?.id === "string" ? body.id.trim() : "";
      if (!orderId || orderId.length > 200) {
        sendJson(response, 400, { error: "A valid order ID is required." });
        return;
      }

      if (request.method === "PATCH") {
        if (body?.paid !== true) {
          sendJson(response, 400, { error: "Set paid to true to mark this order as paid." });
          return;
        }

        try {
          const order = await markStoredOrderPaid(orderId);
          if (!order) {
            sendJson(response, 404, { error: "Order not found." });
            return;
          }
          sendJson(response, 200, { message: "Order marked as paid.", order });
        } catch {
          sendJson(response, 500, { error: "Unable to update order payment status." });
        }
        return;
      }

      try {
        const deleted = await deleteUnpaidStoredOrder(orderId);
        if (!deleted) {
          sendJson(response, 409, { error: "Only unpaid orders can be deleted; this order may already be paid or missing." });
          return;
        }
        sendJson(response, 200, { message: "Unpaid order deleted." });
      } catch {
        sendJson(response, 500, { error: "Unable to delete order." });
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
          token: createAdminToken(),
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
      const authorization = request.headers.authorization || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      if (!isValidAdminToken(token)) {
        sendJson(response, 401, { error: "Admin authorization is required." });
        return;
      }

      if (!request.headers["content-type"]?.includes("multipart/form-data")) {
        sendJson(response, 400, { error: "Expected multipart/form-data." });
        return;
      }

      await mkdir(uploadDir, { recursive: true });

      const form = formidable({
        uploadDir,
        keepExtensions: true,
        maxFileSize: MAX_PRODUCT_IMAGE_SIZE,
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
      const contentType = uploadedFile.mimetype || "";
      if (!isSupportedProductImageType(contentType)) {
        await unlink(savedPath).catch(() => {});
        sendJson(response, 415, { error: "Use a JPEG, PNG, WebP, or AVIF image." });
        return;
      }

      try {
        const pathname = await storeProductImage(await readFile(savedPath), contentType);
        sendJson(response, 200, { pathname, url: productImageUrl(pathname) });
      } finally {
        await unlink(savedPath).catch(() => {});
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/product-image") {
      const pathname = url.searchParams.get("pathname");
      const result = await getProductImage(pathname, request.headers["if-none-match"]);
      if (!result) {
        sendJson(response, 404, { error: "Product image not found." });
        return;
      }

      const headers = {
        "Cache-Control": "public, max-age=31536000, immutable",
        ETag: result.blob.etag,
        "Content-Type": result.blob.contentType,
        "X-Content-Type-Options": "nosniff",
      };
      if (result.statusCode === 304) {
        response.writeHead(304, headers);
        response.end();
        return;
      }

      response.writeHead(200, headers);
      Readable.fromWeb(result.stream).pipe(response);
      return;
    }

    if (request.method === "PUT" && url.pathname === "/api/admin/menu") {
      const body = await parseRequestBody(request);

      if (body.passcode !== adminPasscode) {
        sendJson(response, 401, { error: "Incorrect admin passcode." });
        return;
      }

      const fallbackMenu = await readJson(menuFilePath);
      const currentMenu = await getStoredMenu(fallbackMenu);
      let normalizedMenu;
      try {
        normalizedMenu = normalizeMenuContent(body, currentMenu);
      } catch (error) {
        sendJson(response, 400, { error: error.message || "Invalid admin settings." });
        return;
      }

      await saveStoredMenu(normalizedMenu);
      await writeJson(menuFilePath, normalizedMenu);
      sendJson(response, 200, {
        message: "Menu, banners, contact info, and webhook settings updated.",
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

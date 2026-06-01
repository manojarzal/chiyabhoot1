import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import formidable from "formidable";
import crypto from "node:crypto";
import nodemailer from "nodemailer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const menuFilePath = path.join(projectRoot, "server", "data", "menu.json");
const ordersFilePath = path.join(projectRoot, "server", "data", "orders.json");
const distDir = path.join(projectRoot, "dist");
const adminPasscode = process.env.ADMIN_PASSCODE || "bhancha6-admin";
const adminUser = process.env.ADMIN_USER || "admin";
// Simple in-memory token store for logged-in admin clients (ephemeral)
const adminTokens = new Map();
const port = Number(process.env.PORT || 8787);
const uploadDir = path.join(projectRoot, "server", "uploads");
const usersFilePath = path.join(projectRoot, "server", "data", "users.json");

async function ensureUsersFile() {
  try {
    await readJson(usersFilePath);
  } catch {
    await writeJson(usersFilePath, []);
  }
}

function hashPassword(password, salt = null) {
  const usedSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, usedSalt, 64).toString("hex");
  return { salt: usedSalt, hash: derived };
}

function verifyPassword(password, salt, hash) {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(derived, "hex"), Buffer.from(hash, "hex"));
}

async function sendVerificationEmail(toEmail, verificationUrl) {
  const smtpHost = process.env.SMTP_HOST;
  if (!smtpHost) {
    // SMTP not configured; caller will receive verification URL in the response for testing
    return false;
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'no-reply@example.com',
    to: toEmail,
    subject: 'Verify your email',
    text: `Please verify your email by visiting: ${verificationUrl}`,
    html: `<p>Please verify your email by visiting: <a href="${verificationUrl}">${verificationUrl}</a></p>`,
  });

  return true;
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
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

    const url = new URL(request.url, `http://${request.headers.host}`);

    if (request.method === "GET" && url.pathname === "/api/menu") {
      const menuData = await readJson(menuFilePath);
      sendJson(response, 200, menuData);
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/login") {
      const body = await parseRequestBody(request);
      const identifier = (body.email || body.username || "").toString().trim().toLowerCase();

      if (identifier === "admin") {
        const passcode = (body.passcode || "").toString();
        if (passcode === adminPasscode) {
          const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
          adminTokens.set(token, true);
          sendJson(response, 200, { isAdmin: true, token, email: "admin" });
          return;
        }

        sendJson(response, 401, { error: "Invalid admin passcode." });
        return;
      }

      if (body.email && body.password) {
        await ensureUsersFile();
        const users = await readJson(usersFilePath);
        const user = users.find((u) => u.email === (body.email || "").toString().toLowerCase());

        if (!user) {
          sendJson(response, 401, { error: "Invalid email or password." });
          return;
        }

        if (!user.verified) {
          sendJson(response, 401, { error: "Email not verified." });
          return;
        }

        const ok = verifyPassword((body.password || "").toString(), user.salt, user.passwordHash);
        if (!ok) {
          sendJson(response, 401, { error: "Invalid email or password." });
          return;
        }

        const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        user.token = token;
        await writeJson(usersFilePath, users);
        if (user.isAdmin) {
          adminTokens.set(token, true);
        }

        sendJson(response, 200, { isAdmin: Boolean(user.isAdmin), token, email: user.email });
        return;
      }

      sendJson(response, 400, { error: "Email/password required for login." });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/signup") {
      const body = await parseRequestBody(request);
      const email = (body.email || "").toString().toLowerCase();
      const password = (body.password || "").toString();

      if (!email || !password || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        sendJson(response, 400, { error: "Valid email and password are required." });
        return;
      }

      await ensureUsersFile();
      const users = await readJson(usersFilePath);
      if (users.find((u) => u.email === email)) {
        sendJson(response, 400, { error: "Email already registered." });
        return;
      }

      const { salt, hash } = hashPassword(password);
      const verificationToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const user = {
        id: `user-${Date.now()}`,
        email,
        passwordHash: hash,
        salt,
        verified: false,
        verificationToken,
        isAdmin: false,
        token: null,
      };

      users.push(user);
      await writeJson(usersFilePath, users);

      const host = request.headers.host || `localhost:${port}`;
      const protocol = request.headers["x-forwarded-proto"] || "http";
      const verificationUrl = `${protocol}://${host}/api/verify?token=${verificationToken}`;

      const emailed = await sendVerificationEmail(email, verificationUrl);

      sendJson(response, 200, {
        message: emailed ? "Verification email sent." : "Signup successful; use verificationUrl to verify.",
        verificationUrl: emailed ? undefined : verificationUrl,
      });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/verify") {
      const token = url.searchParams.get("token") || "";
      await ensureUsersFile();
      const users = await readJson(usersFilePath);
      const user = users.find((u) => u.verificationToken === token);
      if (!user) {
        sendJson(response, 400, { error: "Invalid verification token." });
        return;
      }

      user.verified = true;
      user.verificationToken = null;
      await writeJson(usersFilePath, users);
      sendJson(response, 200, { message: "Email verified." });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/orders") {
      const body = await parseRequestBody(request);
      const menuData = await readJson(menuFilePath);
      const existingOrders = await readJson(ordersFilePath);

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

      await writeJson(ordersFilePath, [orderRecord, ...existingOrders].slice(0, 100));

      sendJson(response, 200, {
        message: webhookResult.delivered
          ? "Order sent to the restaurant WhatsApp workflow."
          : `Order saved locally. ${webhookResult.reason}`,
        order: orderRecord,
        webhook: webhookResult,
      });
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

      // Allow admin authorization via passcode, legacy in-memory token, or a verified admin user session
      const authHeader = (request.headers["authorization"] || "").toString();
      const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

      let isAuthorized = false;
      if (body.passcode === adminPasscode) {
        isAuthorized = true;
      } else if (bearer && adminTokens.has(bearer)) {
        isAuthorized = true;
      } else if (bearer) {
        await ensureUsersFile();
        const users = await readJson(usersFilePath);
        const user = users.find((u) => u.token === bearer && u.isAdmin && u.verified);
        if (user) {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        sendJson(response, 401, { error: "Incorrect admin passcode or unauthorized." });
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

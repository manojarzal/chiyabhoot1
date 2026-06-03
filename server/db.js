import sqlite3 from "sqlite3";
import { mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, "data");
const dbPath = path.join(dataDir, "bhancha6.db");

await mkdir(dataDir, { recursive: true });

const sqlite = sqlite3.verbose();
const db = new sqlite.Database(dbPath);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) {
        reject(err);
      } else {
        resolve(this);
      }
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
}

function hashPassword(password, salt = null) {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, actualSalt, 100000, 64, "sha512").toString("hex");
  return { hash, salt: actualSalt };
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

await run("PRAGMA foreign_keys = ON");

await run(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  passwordHash TEXT NOT NULL,
  salt TEXT NOT NULL,
  isAdmin INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL
);
`);

await run(`
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  createdAt TEXT NOT NULL,
  customerName TEXT NOT NULL,
  phone TEXT NOT NULL,
  office TEXT,
  pickupTime TEXT,
  note TEXT,
  paymentMethod TEXT,
  total REAL NOT NULL
);
`);

await run(`
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  orderId TEXT NOT NULL,
  itemId TEXT,
  name TEXT,
  description TEXT,
  price REAL,
  photo TEXT,
  dayId TEXT,
  dayLabel TEXT,
  date TEXT,
  note TEXT,
  category TEXT,
  quantity INTEGER,
  lineTotal REAL,
  FOREIGN KEY(orderId) REFERENCES orders(id) ON DELETE CASCADE
);
`);

async function getUserByEmail(email) {
  return get("SELECT * FROM users WHERE email = ?", [normalizeEmail(email)]);
}

async function createUser({ email, password, isAdmin = false }) {
  const normalizedEmail = normalizeEmail(email);
  const existing = await getUserByEmail(normalizedEmail);
  if (existing) {
    throw new Error("A user with that email already exists.");
  }

  const { hash, salt } = hashPassword(password);
  const id = `user-${Date.now()}`;
  await run(
    `INSERT INTO users (id, email, passwordHash, salt, isAdmin, createdAt) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, normalizedEmail, hash, salt, isAdmin ? 1 : 0, new Date().toISOString()],
  );

  return { id, email: normalizedEmail, isAdmin: !!isAdmin };
}

async function verifyUserPassword(email, password) {
  const user = await getUserByEmail(email);
  if (!user) return null;
  const { hash } = hashPassword(password, user.salt);
  return hash === user.passwordHash ? user : null;
}

async function createOrder(orderRecord) {
  await run("BEGIN TRANSACTION");
  try {
    await run(
      `INSERT INTO orders (id, createdAt, customerName, phone, office, pickupTime, note, paymentMethod, total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderRecord.id,
        orderRecord.createdAt,
        orderRecord.customer.customerName,
        orderRecord.customer.phone,
        orderRecord.customer.office || "",
        orderRecord.customer.pickupTime || "",
        orderRecord.customer.note || "",
        orderRecord.customer.paymentMethod || "",
        Number(orderRecord.total || 0),
      ],
    );

    for (const item of orderRecord.items) {
      await run(
        `INSERT INTO order_items (orderId, itemId, name, description, price, photo, dayId, dayLabel, date, note, category, quantity, lineTotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderRecord.id,
          item.id,
          item.name,
          item.description,
          Number(item.price || 0),
          item.photo || "",
          item.dayId || "",
          item.dayLabel || "",
          item.date || "",
          item.note || "",
          item.category || "",
          Number(item.quantity || 0),
          Number(item.lineTotal || 0),
        ],
      );
    }

    await run("COMMIT");
  } catch (error) {
    await run("ROLLBACK");
    throw error;
  }
}

async function getAllOrders() {
  const orders = await all("SELECT * FROM orders ORDER BY createdAt DESC");
  return Promise.all(
    orders.map(async (order) => {
      const items = await all("SELECT * FROM order_items WHERE orderId = ? ORDER BY id ASC", [order.id]);
      return { ...order, items };
    }),
  );
}

async function migrateFromJson() {
  const usersFile = path.join(dataDir, "users.json");
  const ordersFile = path.join(dataDir, "orders.json");

  const userCount = (await get("SELECT COUNT(*) AS count FROM users")).count || 0;
  if (userCount === 0 && existsSync(usersFile)) {
    const raw = await readFile(usersFile, "utf8");
    const users = JSON.parse(raw);
    for (const user of users) {
      const normalizedEmail = normalizeEmail(user.email);
      const existing = await getUserByEmail(normalizedEmail);
      if (!existing) {
        await run(
          `INSERT INTO users (id, email, passwordHash, salt, isAdmin, createdAt)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            user.id || `user-${Date.now()}`,
            normalizedEmail,
            user.passwordHash,
            user.salt,
            user.isAdmin ? 1 : 0,
            user.createdAt || new Date().toISOString(),
          ],
        );
      }
    }
  }

  const orderCount = (await get("SELECT COUNT(*) AS count FROM orders")).count || 0;
  if (orderCount === 0 && existsSync(ordersFile)) {
    const raw = await readFile(ordersFile, "utf8");
    const orders = JSON.parse(raw);
    for (const order of orders) {
      const existingOrder = await get("SELECT id FROM orders WHERE id = ?", [order.id]);
      if (!existingOrder) {
        await createOrder(order);
      }
    }
  }
}

await migrateFromJson();

export { createUser, getUserByEmail, verifyUserPassword, createOrder, getAllOrders };

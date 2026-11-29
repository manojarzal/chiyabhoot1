import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});

function toOrder(row) {
  return {
    id: row.id,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    customer: row.customer,
    items: row.items,
    total: Number(row.total),
  };
}

export async function createStoredOrder(order) {
  const result = await pool.query(
    `INSERT INTO public.restaurant_orders (id, created_at, customer, items, total)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     RETURNING id, created_at, customer, items, total`,
    [order.id, order.createdAt, JSON.stringify(order.customer), JSON.stringify(order.items), order.total],
  );

  return toOrder(result.rows[0]);
}

export async function getStoredOrders() {
  const result = await pool.query(
    `SELECT id, created_at, customer, items, total
     FROM public.restaurant_orders
     ORDER BY created_at DESC
     LIMIT 500`,
  );

  return result.rows.map(toOrder);
}

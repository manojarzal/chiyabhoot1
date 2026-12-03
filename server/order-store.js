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
    paid: Boolean(row.paid),
  };
}

export async function createStoredOrder(order) {
  const result = await pool.query(
    `INSERT INTO public.restaurant_orders (id, created_at, customer, items, total)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5)
     RETURNING id, created_at, customer, items, total, paid`,
    [order.id, order.createdAt, JSON.stringify(order.customer), JSON.stringify(order.items), order.total],
  );

  return toOrder(result.rows[0]);
}

export async function getStoredOrders() {
  const result = await pool.query(
    `SELECT id, created_at, customer, items, total, paid
     FROM public.restaurant_orders
     ORDER BY created_at DESC
     LIMIT 500`,
  );

  return result.rows.map(toOrder);
}

export async function markStoredOrderPaid(orderId) {
  const result = await pool.query(
    `UPDATE public.restaurant_orders
     SET paid = TRUE
     WHERE id = $1
     RETURNING id, created_at, customer, items, total, paid`,
    [orderId],
  );

  return result.rows[0] ? toOrder(result.rows[0]) : null;
}

export async function deleteUnpaidStoredOrder(orderId) {
  const result = await pool.query(
    `DELETE FROM public.restaurant_orders
     WHERE id = $1 AND paid = FALSE
     RETURNING id`,
    [orderId],
  );

  return result.rowCount > 0;
}

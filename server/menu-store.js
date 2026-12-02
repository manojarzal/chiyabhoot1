import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});

export async function getStoredMenu(fallback) {
  const result = await pool.query(
    "SELECT content FROM public.restaurant_menu_content WHERE id = $1",
    ["default"],
  );

  return result.rows[0]?.content || fallback;
}

export async function saveStoredMenu(content) {
  const result = await pool.query(
    `INSERT INTO public.restaurant_menu_content (id, content)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (id) DO UPDATE
       SET content = EXCLUDED.content, updated_at = now()
     RETURNING content`,
    ["default", JSON.stringify(content)],
  );

  return result.rows[0].content;
}

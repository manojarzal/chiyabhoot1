import { defineHandler } from "nitro";
import { createAdminToken } from "../../../server/admin-auth.js";

const adminPasscode = process.env.ADMIN_PASSCODE || "bhancha6-admin";

export default defineHandler(async (event) => {
  let body = {};

  try {
    body = await event.req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body." }), {
      status: 400,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
      },
    });
  }

  if (body.username !== "admin" || body.passcode !== adminPasscode) {
    return new Response(JSON.stringify({ error: "Invalid email/username or password." }), {
      status: 401,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
      },
    });
  }

  return new Response(JSON.stringify({
    email: "admin",
    isAdmin: true,
    token: createAdminToken(),
  }), {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
});

import { defineHandler } from "nitro";
import menuData from "../../../../server/data/menu.json" with { type: "json" };
import { isValidAdminToken } from "../../../../server/admin-auth.js";
import { MenuValidationError, normalizeMenuContent } from "../../../../server/menu-content.js";
import { getStoredMenu, saveStoredMenu } from "../../../../server/menu-store.js";

const adminPasscode = process.env.ADMIN_PASSCODE || "bhancha6-admin";

function jsonResponse(payload, status) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export default defineHandler(async (event) => {
  let body;
  try {
    body = await event.req.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  const authorization = event.req.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!isValidAdminToken(token) && body.passcode !== adminPasscode) {
    return jsonResponse({ error: "Admin authorization is required." }, 401);
  }

  try {
    const currentMenu = await getStoredMenu(menuData);
    const normalizedMenu = normalizeMenuContent(body, currentMenu);
    const savedMenu = await saveStoredMenu(normalizedMenu);

    return jsonResponse({
      message: "Menu, banners, contact info, and webhook settings updated.",
      ...savedMenu,
    }, 200);
  } catch (error) {
    if (error instanceof MenuValidationError) {
      return jsonResponse({ error: error.message }, 400);
    }
    return jsonResponse({ error: "Unable to save admin changes." }, 500);
  }
});

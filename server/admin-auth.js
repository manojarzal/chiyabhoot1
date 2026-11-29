import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_LIFETIME_SECONDS = 12 * 60 * 60;

function signingSecret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSCODE || "bhancha6-admin";
}

function signature(payload) {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function createAdminToken() {
  const payload = Buffer.from(JSON.stringify({
    sub: "admin",
    exp: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS,
  })).toString("base64url");

  return `${payload}.${signature(payload)}`;
}

export function isValidAdminToken(token) {
  if (typeof token !== "string") return false;

  const [payload, providedSignature, extra] = token.split(".");
  if (!payload || !providedSignature || extra !== undefined) return false;

  const expected = Buffer.from(signature(payload));
  const provided = Buffer.from(providedSignature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return false;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return claims.sub === "admin" && Number.isFinite(claims.exp) && claims.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

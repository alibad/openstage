import { NextResponse } from "next/server";
import { ADMIN_COOKIE } from "@/lib/auth";

/**
 * The admin sign-in. The cookie holds an end time and a signature over it, made
 * with ADMIN_PASSWORD, so changing the password signs everyone out. Middleware
 * runs this file too: Web Crypto only.
 */
export const ADMIN_SESSION_SECONDS = 60 * 60 * 24;

const encoder = new TextEncoder();

/** A local copy with no password set stays open. A deployed one never does. */
const isOpen = () => !process.env.ADMIN_PASSWORD && process.env.NODE_ENV !== "production";

function signingKey(password: string) {
  return crypto.subtle.importKey("raw", encoder.encode(password), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

const signedText = (expires: string) => encoder.encode(`openstage admin until ${expires}`);

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));

/** Compares signatures rather than text, so the time taken gives nothing away. */
export async function isAdminPassword(given: unknown): Promise<boolean> {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || typeof given !== "string" || !given) return false;
  const probe = encoder.encode("password check");
  const signature = await crypto.subtle.sign("HMAC", await signingKey(password), probe);
  return crypto.subtle.verify("HMAC", await signingKey(given), signature, probe);
}

/** The cookie value for someone who has just given the right password. */
export async function createAdminSession(now = Date.now()): Promise<string> {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("ADMIN_PASSWORD is not set");
  const expires = String(now + ADMIN_SESSION_SECONDS * 1000);
  const signature = await crypto.subtle.sign("HMAC", await signingKey(password), signedText(expires));
  return `${expires}.${toHex(signature)}`;
}

export async function isAdminSession(value: string | undefined, now = Date.now()): Promise<boolean> {
  if (isOpen()) return true;
  const password = process.env.ADMIN_PASSWORD;
  const [, expires, signature] = value?.match(/^(\d{13})\.([0-9a-f]{64})$/) ?? [];
  if (!password || !expires || Number(expires) <= now) return false;
  return crypto.subtle.verify("HMAC", await signingKey(password), fromHex(signature), signedText(expires));
}

type Caller = Request & { cookies?: { get(name: string): { value: string } | undefined } };

/** Browsers send the cookie. Tools send `Authorization: Bearer <admin password>`. */
export async function isAdminRequest(request: Caller): Promise<boolean> {
  const cookie =
    request.cookies?.get(ADMIN_COOKIE)?.value ??
    request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE}=([^;]+)`))?.[1];
  if (await isAdminSession(cookie)) return true;
  return isAdminPassword(request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1]);
}

/**
 * Call this first in every admin route: middleware leaves /api alone. Returns
 * the refusal to send back, or null for an admin.
 */
export async function requireAdmin(request: Caller): Promise<NextResponse | null> {
  if (await isAdminRequest(request)) return null;
  return NextResponse.json({ error: "Sign in as an admin at /auth/admin first." }, { status: 401 });
}

/** Headers that pass the caller's own sign-in to another of our routes. */
export function forwardSignIn(request: Request): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of ["cookie", "authorization"]) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  return headers;
}

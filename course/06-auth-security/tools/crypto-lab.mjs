#!/usr/bin/env node
// Crypto lab for Module 06. No dependencies: everything uses the Web Crypto
// API built into Node 20+, the same API src/lib/qf-user/session.ts uses.
//
//   node course/06-auth-security/tools/crypto-lab.mjs pkce
//   node course/06-auth-security/tools/crypto-lab.mjs seal '{"player_id":"p1"}'
//   node course/06-auth-security/tools/crypto-lab.mjs open <sealed>
//   node course/06-auth-security/tools/crypto-lab.mjs tamper '{"player_id":"p1"}'
//   node course/06-auth-security/tools/crypto-lab.mjs jwt-sign '{"playerId":"p1"}' guest 60
//   node course/06-auth-security/tools/crypto-lab.mjs jwt-decode <token>
//   node course/06-auth-security/tools/crypto-lab.mjs jwt-verify <token> guest
//
// The secret comes from LAB_SECRET (default below). Change it between `seal`
// and `open` to see what a rotated QF_SESSION_SECRET does to every session.

const SECRET = process.env.LAB_SECRET ?? "course-lab-secret-not-for-production-use";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---- base64url, as in session.ts L28-L40 ----
function toBase64Url(bytes) {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return new Uint8Array(Buffer.from(padded, "base64"));
}

// ---- PKCE, as in src/lib/qf-user/pkce.ts ----
function createRandomString(length = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(length)));
}
async function createPkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

// ---- AES-GCM sealing, as in session.ts L42-L74 ----
async function getAesKey() {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(SECRET));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(value) {
  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(value)));
  const payload = new Uint8Array(iv.length + ciphertext.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(ciphertext), iv.length);
  return toBase64Url(payload);
}
async function open(sealed) {
  try {
    const bytes = fromBase64Url(sealed);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await getAesKey(), bytes.slice(12));
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    return null; // session.ts L71-L73: any failure means "no session"
  }
}

// ---- HS256 JWT by hand. src/lib/privacy/tokens.ts uses the jose library for
// this; writing it out shows there is no magic: header.payload.signature. ----
async function hmacKey() {
  return crypto.subtle.importKey("raw", encoder.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function jwtSign(payload, audience, seconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256" })));
  const body = toBase64Url(encoder.encode(JSON.stringify({ ...payload, iss: "quranarena", aud: audience, iat: now, exp: now + seconds })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(), encoder.encode(`${header}.${body}`));
  return `${header}.${body}.${toBase64Url(new Uint8Array(signature))}`;
}
function jwtDecode(token) {
  const [header, body] = token.split(".");
  return { header: JSON.parse(decoder.decode(fromBase64Url(header))), payload: JSON.parse(decoder.decode(fromBase64Url(body))) };
}
async function jwtVerify(token, audience) {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "not three parts" };
  const { header, payload } = jwtDecode(token);
  if (header.alg !== "HS256") return { ok: false, reason: `alg ${header.alg} not allowed` };
  // crypto.subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(), fromBase64Url(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) return { ok: false, reason: "bad signature" };
  if (payload.iss !== "quranarena") return { ok: false, reason: "wrong issuer" };
  if (payload.aud !== audience) return { ok: false, reason: `audience is ${payload.aud}, expected ${audience}` };
  if (payload.exp <= Math.floor(Date.now() / 1000)) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}

const [command, arg1, arg2, arg3] = process.argv.slice(2);
switch (command) {
  case "pkce": {
    const verifier = createRandomString(64);
    console.log({ state: createRandomString(), nonce: createRandomString(), code_verifier: verifier, code_challenge: await createPkceChallenge(verifier) });
    break;
  }
  case "seal":
    console.log(await seal(JSON.parse(arg1 ?? "{}")));
    break;
  case "open":
    console.log(await open(arg1 ?? ""));
    break;
  case "tamper": {
    const sealed = await seal(JSON.parse(arg1 ?? '{"player_id":"p1"}'));
    const bytes = fromBase64Url(sealed);
    bytes[20] ^= 1; // flip one bit in the ciphertext
    console.log("original opens to:", await open(sealed));
    console.log("one bit flipped  :", await open(toBase64Url(bytes)));
    break;
  }
  case "jwt-sign":
    console.log(await jwtSign(JSON.parse(arg1 ?? "{}"), arg2 ?? "guest", Number(arg3 ?? 60)));
    break;
  case "jwt-decode":
    console.log(jwtDecode(arg1 ?? ""));
    break;
  case "jwt-verify":
    console.log(await jwtVerify(arg1 ?? "", arg2 ?? "guest"));
    break;
  default:
    console.log("commands: pkce | seal <json> | open <sealed> | tamper [json] | jwt-sign <json> <aud> <seconds> | jwt-decode <token> | jwt-verify <token> <aud>");
}

import { X509Certificate, createHash, verify as verifySignature, createPublicKey } from "node:crypto";

/**
 * Where sealed fingerprints live. On Vercel: Blob storage (connecting a store sets BLOB_STORE_ID, used with the
 * deployment's OIDC token; older setups use BLOB_READ_WRITE_TOKEN). Locally: files under .data/ (development only).
 */

export interface Store {
  /** false if an entry already exists at this path (entries are write-once). */
  put(path: string, data: Uint8Array): Promise<boolean>;
  get(path: string): Promise<Uint8Array | null>;
}

async function blobStore(): Promise<Store> {
  const { put, get } = await import("@vercel/blob");
  // A store is either public or private and every call must say which; learn it from the first call that fails.
  let access: "public" | "private" = process.env.BLOB_ACCESS === "private" ? "private" : "public";
  const wrongAccess = (e: unknown) => e instanceof Error && /access|private|public/i.test(e.message) && !/exists/i.test(e.message);
  const withAccess = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (!wrongAccess(e)) throw e;
      access = access === "public" ? "private" : "public";
      return fn();
    }
  };
  return {
    async put(path, data) {
      try {
        await withAccess(() =>
          put(path, Buffer.from(data), {
            access,
            addRandomSuffix: false,
            allowOverwrite: false,
            contentType: "application/octet-stream",
          }),
        );
        return true;
      } catch (e) {
        if (e instanceof Error && /exists/i.test(e.message)) return false;
        throw e;
      }
    },
    async get(path) {
      const r = await withAccess(() => get(path, { access, useCache: false }));
      if (!r || !r.stream) return null;
      return new Uint8Array(await new Response(r.stream).arrayBuffer());
    },
  };
}

async function fileStore(): Promise<Store> {
  const fs = await import("node:fs/promises");
  const dir = new URL(".data/", `file://${process.cwd()}/`);
  await fs.mkdir(dir, { recursive: true });
  const file = (path: string) => new URL(path.replaceAll("/", "_"), dir);
  return {
    async put(path, data) {
      try {
        await fs.writeFile(file(path), data, { flag: "wx" });
        return true;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
        throw e;
      }
    },
    async get(path) {
      try {
        return new Uint8Array(await fs.readFile(file(path)));
      } catch {
        return null;
      }
    },
  };
}

let store: Promise<Store> | null = null;
export const getStore = () => {
  const blob = !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
  if (!blob && process.env.VERCEL) throw new Error("Blob store not connected");
  return (store ??= blob ? blobStore() : fileStore());
};

// ── App Attest ───────────────────────────────────────────────────────────────────────────────────────
//
// Only the real app, on a real iPhone, can make Apple-backed signatures: its key lives in the phone's Secure Enclave,
// and Apple certifies (once per install) that the key belongs to this app. Fingerprints uploaded with such a
// signature are stored as "attested"; everything else (web, older app versions, scripts) as "legacy", which the app
// shows as unverified. See https://developer.apple.com/documentation/devicecheck/validating-apps-that-connect-to-your-server

/** Team ID + bundle ID: attestations and assertions are bound to it (the rpIdHash). */
const APP_ID = process.env.APP_ID ?? "5P48FJKNSV.kr.nofakecam.app";

/** https://www.apple.com/certificateauthority/Apple_App_Attestation_Root_CA.pem (SHA-256 1C:B9:82:3B:…:C9:32) */
export const APPLE_ROOT = `-----BEGIN CERTIFICATE-----
MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYw
JAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwK
QXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNa
Fw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlv
biBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9y
bmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdh
NbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9au
Yen1mMEvRq9Sk3Jm5X8U62H+xTD3FE9TgS41o0IwQDAPBgNVHRMBAf8EBTADAQH/
MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMCAQYw
CgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTvb7vn
53O5+FRXgeLhpJ06ysC5PrOyAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpqtijV
oyFraWVIyd/dganmrduC1bmTBGwD
-----END CERTIFICATE-----`;

const sha256 = (...parts: (Uint8Array | string)[]) => {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return new Uint8Array(h.digest());
};
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/**
 * What the app signs. The attestation's challenge only has to name the key: replaying an attestation registers
 * the same public key again, which gives nothing without the private key. An upload's signature covers the lookup
 * key and the exact bytes stored, so it can't be moved to other content; replaying it stores nothing new
 * (entries are write-once).
 */
export const attestChallenge = (keyId: Uint8Array) => `nofakecam:attest:${hex(keyId)}`;
export const putClientData = (key: string, box: Uint8Array) => `nofakecam:put:${key}:${hex(sha256(box))}`;

/** Minimal CBOR decoder: what App Attest objects use (maps, arrays, byte/text strings, integers). */
export function cbor(buf: Uint8Array): unknown {
  let at = 0;
  const uint = (info: number): number => {
    if (info < 24) return info;
    const n = [1, 2, 4, 8][info - 24];
    if (n === undefined || at + n > buf.length) throw new Error("cbor");
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + buf[at++];
    return v;
  };
  const item = (): unknown => {
    if (at >= buf.length) throw new Error("cbor");
    const b = buf[at++];
    const type = b >> 5;
    const info = b & 31;
    if (type === 7) return info === 20 ? false : info === 21 ? true : null;
    const n = uint(info);
    switch (type) {
      case 0:
        return n;
      case 1:
        return -1 - n;
      case 2:
      case 3: {
        if (at + n > buf.length) throw new Error("cbor");
        const s = buf.subarray(at, (at += n));
        return type === 2 ? s : new TextDecoder().decode(s);
      }
      case 4:
        return Array.from({ length: n }, item);
      case 5: {
        const m: Record<string, unknown> = {};
        for (let i = 0; i < n; i++) m[String(item())] = item();
        return m;
      }
    }
    throw new Error("cbor");
  };
  return item();
}

/** DER: the value of the extension `oid` (dotted) in a certificate, or null. */
function extension(der: Uint8Array, oid: string): Uint8Array | null {
  // Encode the OID's arcs to find it in the certificate.
  const arcs = oid.split(".").map(Number);
  const body = [40 * arcs[0] + arcs[1]];
  for (const a of arcs.slice(2)) {
    const b7 = [a & 127];
    for (let v = a >> 7; v; v >>= 7) b7.unshift((v & 127) | 128);
    body.push(...b7);
  }
  const pat = [6, body.length, ...body];
  for (let i = 0; i + pat.length <= der.length; i++) {
    if (!pat.every((v, j) => der[i + j] === v)) continue;
    let at = i + pat.length;
    if (der[at] === 1) at += 3; // critical: BOOLEAN
    const v = tlv(der, at);
    return v && v.tag === 4 ? der.subarray(v.start, v.end) : null;
  }
  return null;
}

function tlv(der: Uint8Array, at: number) {
  if (at + 2 > der.length) return null;
  const tag = der[at];
  let len = der[at + 1];
  let start = at + 2;
  if (len & 128) {
    const n = len & 127;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + der[start + i];
    start += n;
  }
  return start + len <= der.length ? { tag, start, end: start + len } : null;
}

type AuthData = { rpIdHash: Uint8Array; counter: number; aaguid: Uint8Array; credId: Uint8Array };
function authData(a: Uint8Array): AuthData {
  if (a.length < 37) throw new Error("authData");
  const counter = ((a[33] << 24) | (a[34] << 16) | (a[35] << 8) | a[36]) >>> 0;
  const res: AuthData = { rpIdHash: a.subarray(0, 32), counter, aaguid: new Uint8Array(), credId: new Uint8Array() };
  if (a.length >= 55) {
    res.aaguid = a.subarray(37, 53);
    const n = (a[53] << 8) | a[54];
    res.credId = a.subarray(55, 55 + n);
  }
  return res;
}

const AAGUID = { production: "appattest\0\0\0\0\0\0\0", development: "appattestdevelop" };
export type KeyRecord = { spki: string; env: "production" | "development" };

/**
 * Checks an attestation object from DCAppAttestService.attestKey (Apple's steps 1–9) and returns the key to store.
 * root/appId are parameters for tests; production uses Apple's root and this app.
 */
export function verifyAttestation(
  keyId: Uint8Array,
  attestation: Uint8Array,
  { root = APPLE_ROOT, appId = APP_ID, now = new Date() } = {},
): KeyRecord {
  const obj = cbor(attestation) as { fmt?: string; attStmt?: { x5c?: Uint8Array[] }; authData?: Uint8Array };
  const x5c = obj.attStmt?.x5c;
  if (obj.fmt !== "apple-appattest" || !Array.isArray(x5c) || x5c.length < 2 || !(obj.authData instanceof Uint8Array))
    throw new Error("format");
  // 1. Certificate chain: credential cert ← intermediate ← Apple App Attestation Root CA, all currently valid.
  const chain = [...x5c.map((d) => new X509Certificate(d)), new X509Certificate(root)];
  for (let i = 0; i < chain.length - 1; i++) {
    if (!chain[i].checkIssued(chain[i + 1]) || !chain[i].verify(chain[i + 1].publicKey)) throw new Error("chain");
  }
  for (const c of chain) if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new Error("expired");
  // 2–4. The nonce in the credential certificate covers authData and our challenge.
  const nonce = sha256(obj.authData, sha256(attestChallenge(keyId)));
  const ext = extension(chain[0].raw, "1.2.840.113635.100.8.2");
  // SEQUENCE { [1] { OCTET STRING nonce } }
  const seq = ext && tlv(ext, 0);
  const tagged = seq && tlv(ext, seq.start);
  const oct = tagged && tlv(ext, tagged.start);
  if (!oct || oct.tag !== 4 || !same(ext.subarray(oct.start, oct.end), nonce)) throw new Error("nonce");
  // 5. The key id is the SHA-256 of the certified public key (uncompressed P-256 point: the last 65 bytes of SPKI).
  const spki = new Uint8Array(chain[0].publicKey.export({ type: "spki", format: "der" }));
  if (!same(sha256(spki.subarray(spki.length - 65)), keyId)) throw new Error("keyId");
  // 6–9. Bound to this app, fresh key, from Apple's App Attest service, for this key.
  const ad = authData(obj.authData);
  if (!same(ad.rpIdHash, sha256(appId))) throw new Error("appId");
  if (ad.counter !== 0) throw new Error("counter");
  const aaguid = new TextDecoder().decode(ad.aaguid);
  const env = aaguid === AAGUID.production ? "production" : aaguid === AAGUID.development ? "development" : null;
  if (!env) throw new Error("aaguid");
  if (!same(ad.credId, keyId)) throw new Error("credId");
  return { spki: Buffer.from(spki).toString("base64"), env };
}

/**
 * Checks an assertion from DCAppAttestService.generateAssertion over clientData.
 * The signature counter isn't tracked: assertions are bound to the exact content stored, and entries are write-once,
 * so a replayed assertion can't store anything new.
 */
export function verifyAssertion(key: KeyRecord, assertion: Uint8Array, clientData: string, { appId = APP_ID } = {}) {
  const obj = cbor(assertion) as { signature?: Uint8Array; authenticatorData?: Uint8Array };
  if (!(obj.signature instanceof Uint8Array) || !(obj.authenticatorData instanceof Uint8Array)) throw new Error("format");
  const nonce = sha256(obj.authenticatorData, sha256(clientData));
  const pub = createPublicKey({ key: Buffer.from(key.spki, "base64"), format: "der", type: "spki" });
  if (!verifySignature("sha256", nonce, pub, obj.signature)) throw new Error("signature");
  if (!same(authData(obj.authenticatorData).rpIdHash, sha256(appId))) throw new Error("appId");
}

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * /api/fp/:key — sealed fingerprints by lookup key (64 hex chars).
 *   PUT  body = sealed fingerprint (≤ 41 KB) → 201, or 409 if the key is taken (entries can't be replaced, so a
 *        stored fingerprint can't be swapped for that of an edited photo).
 *        With x-attest-key + x-attest-assertion (App Attest, see above) it's stored as attested; a bad signature
 *        → 401 "bad assertion", an unknown key → 401 "unknown key" (attest it first). Without: stored as legacy.
 *   GET  → 200 body with x-attested: 1 | 0, or 404.
 * /api/fp/attest — POST {keyId, attestation} (base64) → 201: registers an app key.
 * The server can't read entries: they're encrypted with a key that only exists inside the photo.
 */

// Largest real entry: a square photo's fingerprint, 16 + 2·128² + 2·64² = 40 976 bytes before deflate (which can
// only add a few bytes to it), plus a 12-byte IV and 16-byte tag. Anything bigger isn't a fingerprint.
const MAX = 41 * 1024;
const MAX_ATTEST = 16 * 1024; // an attestation object with its receipt is ~5 KB
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, PUT, POST, OPTIONS",
  "access-control-allow-headers": "content-type, x-attest-key, x-attest-assertion",
  "access-control-expose-headers": "x-attested",
  "access-control-max-age": "86400",
};

const reply = (status: number, body?: BodyInit, type = "text/plain", extra: Record<string, string> = {}) =>
  new Response(body ?? null, { status, headers: { ...CORS, "content-type": type, ...extra } });

const b64 = (s: string | null) => {
  if (!s || !/^[A-Za-z0-9+/=_-]+$/.test(s)) return null;
  return new Uint8Array(Buffer.from(s, "base64"));
};

async function attest(req: Request, store: Store): Promise<Response> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_ATTEST) return reply(413, "too large");
  let body: { keyId?: string; attestation?: string };
  try {
    body = JSON.parse(await req.text());
  } catch {
    return reply(400, "bad body");
  }
  const keyId = b64(body.keyId ?? null);
  const att = b64(body.attestation ?? null);
  if (!keyId || keyId.length !== 32 || !att || att.length > MAX_ATTEST) return reply(400, "bad body");
  let rec: KeyRecord;
  try {
    rec = verifyAttestation(keyId, att);
  } catch (e) {
    return reply(401, `bad attestation (${e instanceof Error ? e.message : "?"})`);
  }
  // Already registered (an earlier try got through): same key, same record.
  await store.put(`key/${hex(keyId)}`, new TextEncoder().encode(JSON.stringify(rec)));
  return reply(201);
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return reply(204);
  const last = new URL(req.url).pathname.split("/").pop() ?? "";
  let store: Store;
  try {
    store = await getStore();
  } catch {
    return reply(503, "storage not configured");
  }
  if (last === "attest") return req.method === "POST" ? attest(req, store) : reply(405, "method not allowed");
  const key = /^[0-9a-f]{64}$/.test(last) ? last : null;
  if (!key) return reply(400, "bad key");
  if (req.method === "GET") {
    const a = await store.get(`fpa/${key}`);
    if (a) return reply(200, a as BodyInit, "application/octet-stream", { "x-attested": "1" });
    const l = await store.get(`fp/${key}`);
    return l ? reply(200, l as BodyInit, "application/octet-stream", { "x-attested": "0" }) : reply(404, "not found");
  }
  if (req.method === "PUT") {
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX) return reply(413, "too large");
    const data = new Uint8Array(await req.arrayBuffer());
    if (data.length < 28 || data.length > MAX) return reply(400, "bad body");
    const keyId = b64(req.headers.get("x-attest-key"));
    const assertion = b64(req.headers.get("x-attest-assertion"));
    if (!keyId && !assertion) return (await store.put(`fp/${key}`, data)) ? reply(201) : reply(409, "exists");
    if (!keyId || keyId.length !== 32 || !assertion) return reply(400, "bad attestation headers");
    const raw = await store.get(`key/${hex(keyId)}`);
    if (!raw) return reply(401, "unknown key");
    try {
      verifyAssertion(JSON.parse(new TextDecoder().decode(raw)) as KeyRecord, assertion, putClientData(key, data));
    } catch {
      return reply(401, "bad assertion");
    }
    return (await store.put(`fpa/${key}`, data)) ? reply(201) : reply(409, "exists");
  }
  return reply(405, "method not allowed");
}

export const GET = handle;
export const PUT = handle;
export const POST = handle;
export const OPTIONS = handle;

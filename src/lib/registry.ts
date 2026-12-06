/**
 * Fingerprint registry: at capture the photo's fingerprint is stored on the server; at verification it is
 * fetched back with the id read from the photo's pattern.
 *
 * Privacy: the server only ever sees
 *   - a lookup key  = SHA-256("nofakecam:lookup:" ‖ id) and
 *   - the fingerprint encrypted with AES-GCM under SHA-256("nofakecam:key:" ‖ id).
 * The 64-bit id exists only inside the photo, so whoever holds the photo can open its fingerprint, and the server
 * (or anyone reading its storage) can't — not even to tell which photo an entry belongs to.
 */

import { Capacitor, registerPlugin } from "@capacitor/core";

/** Fingerprint API base (the server/ project on Vercel); NEXT_PUBLIC_FP_API overrides it, e.g. for a local server. */
export const API = (process.env.NEXT_PUBLIC_FP_API ?? "https://nofakecam-fp-api.vercel.app/api").replace(/\/$/, "");

const enc = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");

async function sha256(label: string, id: Uint8Array) {
  const data = new Uint8Array([...enc.encode(label), ...id]);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data));
}

export async function lookupKey(id: Uint8Array) {
  return hex(await sha256("nofakecam:lookup:", id));
}

async function aesKey(id: Uint8Array) {
  return crypto.subtle.importKey("raw", await sha256("nofakecam:key:", id), "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Compress + encrypt: [12-byte IV][AES-GCM ciphertext]. */
export async function seal(fp: Uint8Array, id: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = await pipe(fp, new CompressionStream("deflate-raw"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(id), packed as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

/** Decrypt + decompress; throws if the box wasn't sealed for this id. */
export async function unseal(box: Uint8Array, id: Uint8Array) {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.slice(0, 12) }, await aesKey(id), box.slice(12));
  return pipe(new Uint8Array(pt), new DecompressionStream("deflate-raw"));
}

// ── upload, with a retry queue for photos taken offline ──────────────────────────────────────────────

const QUEUE = "nofakecam.pending";
type Pending = { key: string; box: string }; // box: base64

const b64 = (b: Uint8Array) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join(""));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function readQueue(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE) ?? "[]") as Pending[];
  } catch {
    return [];
  }
}
function writeQueue(q: Pending[]) {
  try {
    localStorage.setItem(QUEUE, JSON.stringify(q));
  } catch {
    // storage unavailable: the entry stays only in memory for this session
  }
}

// ── App Attest (iOS app): uploads signed by a key Apple certifies as this app's ─────────────────────────
//
// The server stores signed uploads as "attested" and everything else (web, older versions, scripts that copied this
// code) as "legacy"; verification only vouches for attested entries. See server/api/fp/[key].ts.

const AppAttest = registerPlugin<{
  isSupported(): Promise<{ supported: boolean }>;
  generateKey(): Promise<{ keyId: string }>;
  attestKey(o: { keyId: string; clientDataHash: string }): Promise<{ attestation: string }>;
  generateAssertion(o: { keyId: string; clientDataHash: string }): Promise<{ assertion: string }>;
}>("AppAttest");

const ATTEST = "nofakecam.attestKey";
type AttestKey = { id: string; attested: boolean }; // id: base64, as DCAppAttestService gives it

let supported: Promise<boolean> | null = null;
const attestSupported = () =>
  (supported ??= Capacitor.getPlatform() === "ios" ? AppAttest.isSupported().then((r) => r.supported, () => false) : Promise.resolve(false));

const hashB64 = async (s: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));
const loadKey = (): AttestKey | null => {
  try {
    return JSON.parse(localStorage.getItem(ATTEST) ?? "null") as AttestKey | null;
  } catch {
    return null;
  }
};
const saveKey = (k: AttestKey | null) => (k ? localStorage.setItem(ATTEST, JSON.stringify(k)) : localStorage.removeItem(ATTEST));

/**
 * This install's key, certified by Apple and registered with the server (once). Throws if that can't happen now.
 * Concurrent uploads (a new photo while the queue flushes) share one run, so only one key is ever made.
 */
let keyRun: Promise<string> | null = null;
function attestedKey(): Promise<string> {
  keyRun ??= makeAttestedKey().finally(() => (keyRun = null));
  return keyRun;
}

async function makeAttestedKey(): Promise<string> {
  let k = loadKey();
  if (!k) saveKey((k = { id: (await AppAttest.generateKey()).keyId, attested: false }));
  if (k.attested) return k.id;
  const challenge = `nofakecam:attest:${hex(unb64(k.id))}`;
  let attestation: string;
  try {
    ({ attestation } = await AppAttest.attestKey({ keyId: k.id, clientDataHash: await hashB64(challenge) }));
  } catch (e) {
    if ((e as { code?: string }).code === "invalidKey") saveKey(null); // a new key next time
    throw e;
  }
  const r = await fetch(`${API}/fp/attest`, {
    method: "POST",
    body: JSON.stringify({ keyId: k.id, attestation }),
    headers: { "content-type": "application/json" },
  });
  if (r.status === 401) saveKey(null); // Apple's certificate didn't check out: start over with a new key
  if (!r.ok) throw new Error(`attest ${r.status}`);
  saveKey({ ...k, attested: true });
  return k.id;
}

/** Headers proving the upload comes from this app; none where App Attest doesn't exist (web, simulator). */
async function attestHeaders(key: string, box: Uint8Array): Promise<Record<string, string>> {
  if (!(await attestSupported())) return {};
  const keyId = await attestedKey();
  const boxHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", box as BufferSource)));
  const clientDataHash = await hashB64(`nofakecam:put:${key}:${boxHash}`);
  try {
    const { assertion } = await AppAttest.generateAssertion({ keyId, clientDataHash });
    return { "x-attest-key": keyId, "x-attest-assertion": assertion };
  } catch (e) {
    if ((e as { code?: string }).code === "invalidKey") saveKey(null);
    throw e;
  }
}

async function put(key: string, box: Uint8Array, retry = true): Promise<void> {
  const headers = { "content-type": "application/octet-stream", ...(await attestHeaders(key, box)) };
  const r = await fetch(`${API}/fp/${key}`, { method: "PUT", body: box as BodyInit, headers });
  // The server lost track of this key (or never had it): register it again, once.
  if (r.status === 401 && retry && (await r.text()) === "unknown key") {
    const k = loadKey();
    if (k) saveKey({ ...k, attested: false });
    return put(key, box, false);
  }
  // 409: already stored (an earlier retry got through) — that's done too.
  if (!r.ok && r.status !== 409) throw new Error(`upload ${r.status}`);
}

/** Store the fingerprint; on failure it's queued and retried by flushPending(). Resolves true when stored now. */
export async function register(id: Uint8Array, fp: Uint8Array): Promise<boolean> {
  const key = await lookupKey(id);
  const box = await seal(fp, id);
  try {
    if (!API) throw new Error("no server configured"); // keep it queued until a build with a server
    await put(key, box);
    return true;
  } catch {
    writeQueue([...readQueue().filter((p) => p.key !== key), { key, box: b64(box) }]);
    return false;
  }
}

/** Retry queued uploads (app start, back online). Returns how many are still waiting. */
export async function flushPending(): Promise<number> {
  if (!API) return 0;
  const left: Pending[] = [];
  for (const p of readQueue()) {
    try {
      await put(p.key, unb64(p.box));
    } catch {
      left.push(p);
    }
  }
  writeQueue(left);
  return left.length;
}

export const pendingCount = () => readQueue().length;

// ── lookup ───────────────────────────────────────────────────────────────────────────────────────────

/** attested: uploaded by the genuine app (App Attest); false for legacy entries anyone could have uploaded. */
export type Lookup = { kind: "found"; fp: Uint8Array; attested: boolean } | { kind: "missing" } | { kind: "offline" };

/** Fingerprints shipped with the app (the home-screen sample), by lookup key → URL. */
const BUNDLED: Record<string, string> = {};
export function bundle(key: string, url: string) {
  BUNDLED[key] = url;
}

export async function fetchFingerprint(id: Uint8Array): Promise<Lookup> {
  const key = await lookupKey(id);
  let box: Uint8Array | null = null;
  let attested = true; // the bundled sample ships inside the app
  try {
    if (BUNDLED[key]) box = new Uint8Array(await (await fetch(BUNDLED[key])).arrayBuffer());
    else {
      if (!API) return { kind: "offline" };
      const r = await fetch(`${API}/fp/${key}`);
      if (r.status === 404) return { kind: "missing" };
      if (!r.ok) return { kind: "offline" };
      attested = r.headers.get("x-attested") === "1";
      box = new Uint8Array(await r.arrayBuffer());
    }
  } catch {
    return { kind: "offline" };
  }
  try {
    return { kind: "found", fp: await unseal(box, id), attested };
  } catch {
    return { kind: "missing" }; // not sealed for this id: treat as unknown
  }
}

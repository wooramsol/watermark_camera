/**
 * Where sealed fingerprints live. On Vercel: Blob storage (connecting a store sets BLOB_STORE_ID, used with the
 * deployment's OIDC token; older setups use BLOB_READ_WRITE_TOKEN). Locally: files under .data/ (development only).
 */

export interface Store {
  /** false if an entry already exists under this key (entries are write-once). */
  put(key: string, data: Uint8Array): Promise<boolean>;
  get(key: string): Promise<Uint8Array | null>;
}

const path = (key: string) => `fp/${key}`;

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
    async put(key, data) {
      try {
        await withAccess(() =>
          put(path(key), Buffer.from(data), {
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
    async get(key) {
      const r = await withAccess(() => get(path(key), { access, useCache: false }));
      if (!r || !r.stream) return null;
      return new Uint8Array(await new Response(r.stream).arrayBuffer());
    },
  };
}

async function fileStore(): Promise<Store> {
  const fs = await import("node:fs/promises");
  const dir = new URL(".data/", `file://${process.cwd()}/`);
  await fs.mkdir(dir, { recursive: true });
  return {
    async put(key, data) {
      try {
        await fs.writeFile(new URL(key, dir), data, { flag: "wx" });
        return true;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
        throw e;
      }
    },
    async get(key) {
      try {
        return new Uint8Array(await fs.readFile(new URL(key, dir)));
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

/**
 * /api/fp/:key — sealed fingerprints by lookup key (64 hex chars).
 *   PUT  body = sealed fingerprint (≤ 41 KB) → 201, or 409 if the key is taken (entries can't be replaced, so a
 *        stored fingerprint can't be swapped for that of an edited photo).
 *   GET  → 200 body, or 404.
 * The server can't read entries: they're encrypted with a key that only exists inside the photo.
 */

// Largest real entry: a square photo's fingerprint, 16 + 2·128² + 2·64² = 40 976 bytes before deflate (which can
// only add a few bytes to it), plus a 12-byte IV and 16-byte tag. Anything bigger isn't a fingerprint.
const MAX = 41 * 1024;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, PUT, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};

const reply = (status: number, body?: BodyInit, type = "text/plain") =>
  new Response(body ?? null, { status, headers: { ...CORS, "content-type": type } });

function keyOf(req: Request) {
  const k = new URL(req.url).pathname.split("/").pop() ?? "";
  return /^[0-9a-f]{64}$/.test(k) ? k : null;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return reply(204);
  const key = keyOf(req);
  if (!key) return reply(400, "bad key");
  let store: Store;
  try {
    store = await getStore();
  } catch {
    return reply(503, "storage not configured");
  }
  if (req.method === "GET") {
    const data = await store.get(key);
    return data ? reply(200, data as BodyInit, "application/octet-stream") : reply(404, "not found");
  }
  if (req.method === "PUT") {
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX) return reply(413, "too large");
    const data = new Uint8Array(await req.arrayBuffer());
    if (data.length < 28 || data.length > MAX) return reply(400, "bad body");
    return (await store.put(key, data)) ? reply(201) : reply(409, "exists");
  }
  return reply(405, "method not allowed");
}

export const GET = handle;
export const PUT = handle;
export const OPTIONS = handle;

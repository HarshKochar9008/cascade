import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { CONTRACTS_HEADER, contractsTag } from "../../shared/deployments.js";

const ADDRESS = /^[GC][A-Z2-7]{55}$/;
const MAX_ACTIVITY = 100;
const STALE_AFTER = 60; // seconds
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".woff2": "font/woff2", ".json": "application/json",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseId(raw) {
  if (!/^\d{1,10}$/.test(raw) || Number(raw) > 0xffffffff) throw new HttpError(400, "Invalid id");
  return Number(raw);
}

function found(row, what) {
  if (!row) throw new HttpError(404, `${what} not found`);
  return row;
}

export function createApi({ db, status, lookup, corsOrigin, staticDir, streamContract, poolContract, log = console }) {
  const health = () => {
    const s = status();
    const fresh = s.syncedAt !== null && Date.now() / 1000 - s.syncedAt < STALE_AFTER;
    return { ok: fresh, ledger: s.ledger, syncedAt: s.syncedAt };
  };

  // Without this the answer could leave out pools they back, so don't give one.
  const lookUp = (address) =>
    lookup(address).catch(() => { throw new HttpError(503, "Couldn't look up this address"); });

  async function route(url) {
    const [, , resource, param, ...rest] = url.pathname.split("/");
    if (rest.length) throw new HttpError(404, "Not found");
    if (resource === "health") return health();
    // Never serve an index that is empty or behind as if it were current.
    if (!health().ok) throw new HttpError(503, "Index is syncing");
    switch (resource) {
      case "stats": return db.counts();
      case "streams": return found(db.stream(parseId(param ?? "")), "Stream");
      case "pools": return found(db.pool(parseId(param ?? "")), "Pool");
      case "accounts":
        if (!ADDRESS.test(param ?? "")) throw new HttpError(400, "Invalid address");
        await lookUp(param);
        return db.account(param);
      case "activity": {
        const limit = Number(url.searchParams.get("limit") ?? 50);
        if (!Number.isInteger(limit) || limit < 1) throw new HttpError(400, "Invalid limit");
        const account = url.searchParams.get("account");
        if (account !== null && !ADDRESS.test(account)) throw new HttpError(400, "Invalid address");
        if (account !== null) await lookUp(account);
        return db.activity(Math.min(limit, MAX_ACTIVITY), account);
      }
      default: throw new HttpError(404, "Not found");
    }
  }

  function sendJson(res, code, body) {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Expose-Headers": CONTRACTS_HEADER,
      [CONTRACTS_HEADER]: contractsTag(streamContract, poolContract),
      "X-Content-Type-Options": "nosniff",
    });
    res.end(JSON.stringify(body));
  }

  async function sendFile(res, pathname) {
    const file = normalize(join(staticDir, pathname === "/" ? "index.html" : pathname));
    if (!file.startsWith(staticDir + sep)) throw new HttpError(404, "Not found");
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new HttpError(404, "Not found");
    res.writeHead(200, {
      "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      "Content-Length": info.size,
      "X-Content-Type-Options": "nosniff",
    });
    createReadStream(file).on("error", (e) => res.destroy(e)).pipe(res);
  }

  return createServer(async (req, res) => {
    try {
      if (req.method !== "GET") throw new HttpError(405, "Method not allowed");
      const url = new URL(req.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) sendJson(res, 200, await route(url));
      else await sendFile(res, decodeURIComponent(url.pathname));
    } catch (e) {
      const known = e instanceof HttpError || e instanceof URIError || e.code === "ERR_INVALID_URL";
      if (!known) log.error("[http]", e);
      if (res.headersSent) return res.destroy();
      sendJson(res, e.status ?? (known ? 400 : 500), { error: known ? e.message : "Internal error" });
    }
  });
}

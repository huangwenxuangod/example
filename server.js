import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "public");
const port = Number(process.env.PORT || 8787);

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function normalizeBaseUrl(value) {
  if (!value) return "";
  return value.trim().replace(/\/+$/, "");
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const data = await readFile(filePath);
    const type = contentTypes[extname(filePath)] || "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(data);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

async function proxyToNewApi(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const targetPath = requestUrl.pathname.replace(/^\/api\/proxy/, "") || "/";
  const baseUrl = normalizeBaseUrl(req.headers["x-new-api-base-url"] || process.env.NEW_API_BASE_URL);
  const apiKey = req.headers["x-new-api-key"] || process.env.NEW_API_KEY || "";

  if (!baseUrl) {
    sendJson(res, 400, { error: "Missing New API base URL" });
    return;
  }

  let target;
  try {
    target = new URL(`${baseUrl}${targetPath}${requestUrl.search}`);
  } catch {
    sendJson(res, 400, { error: "Invalid New API base URL" });
    return;
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    sendJson(res, 400, { error: "Only http and https upstreams are supported" });
    return;
  }

  const headers = {
    "content-type": req.headers["content-type"] || "application/json",
    accept: req.headers.accept || "application/json"
  };

  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  try {
    const body = ["GET", "HEAD"].includes(req.method || "") ? undefined : await readBody(req);
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      duplex: "half"
    });

    const responseHeaders = {
      "content-type": upstream.headers.get("content-type") || "application/octet-stream",
      "cache-control": "no-store"
    };

    res.writeHead(upstream.status, responseHeaders);
    if (!upstream.body) {
      res.end();
      return;
    }

    for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch (error) {
    sendJson(res, 502, {
      error: "Failed to reach New API upstream",
      detail: error instanceof Error ? error.message : String(error)
    });
  }
}

const server = createServer((req, res) => {
  if (req.url?.startsWith("/api/proxy/")) {
    proxyToNewApi(req, res);
    return;
  }

  serveStatic(req, res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`New2API relay page running at http://127.0.0.1:${port}`);
});

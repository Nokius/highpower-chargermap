/**
 * ChargeMap server: serves the static frontend and a /api/chargers endpoint.
 *
 * M1: sample data. M2 replaces SAMPLE_CHARGERS with the cached
 * chargecloud.de fetch (1-day TTL).
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT || 8080);
const __dirname = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC_DIR = join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".map": "application/json",
};

// M1 sample data — replaced by the chargecloud.de fetch in M2.
const SAMPLE_CHARGERS = [
  {
    id: "sample-1",
    name: "Sample HPC — Autobahn Rasthof",
    cpo: "IONITY",
    address: "A2, Rasthof",
    postal_code: "53474",
    city: "Bad Neuenahr",
    country: "DE",
    lat: 50.3815,
    lon: 7.5175,
    max_kw: 500,
    status: "AVAILABLE",
    connectors: ["CCS2"],
    is_sample: true,
  },
];

function json(res, code, body) {
  const payload = JSON.stringify(body);
  res.writeHead(code, { "content-type": MIME[".json"] });
  res.end(payload);
}

async function serveStatic(req, res) {
  const urlPath = new URL(req.url, "http://localhost").pathname;
  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const file = normalize(join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/api/chargers" || req.url.startsWith("/api/chargers?")) {
      return json(res, 200, SAMPLE_CHARGERS);
    }
    if (req.url.startsWith("/api/")) {
      return json(res, 404, { error: "unknown endpoint" });
    }
    await serveStatic(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: "internal error" });
  }
});

server.listen(PORT, () => console.log(`ChargeMap listening on :${PORT}`));

// fetchWithRetry must forward `method` and `body`, not just `headers`.
//
// NOBIL's datadump is a POST whose `apikey` lives in the body. The helper
// used to spread only `{ headers }` into fetch(), silently dropping the
// method + body, so the request arrived bodyless and NOBIL answered
// `401 "Get a valid api-key at NOBIL.no"` — which is exactly what kept
// Norway empty (issue-076). This test pins the fix with a local server
// that requires the body, so it runs without network access.
//
// Run: node --test test/httputil.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import { fetchWithRetry } from "../app/httputil.js";

// A server that echoes what it received and, like NOBIL, only answers 200
// when it actually got a body — otherwise 401 (the "no api-key" signature).
function startEcho() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        if (!body) {
          res.writeHead(401, { "content-type": "text/plain" });
          res.end("Get a valid api-key at NOBIL.no");
        } else {
          res.writeHead(200, { "content-type": "text/plain" });
          res.end(`echo:${req.method}:${body}`);
        }
      });
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

test("fetchWithRetry forwards method + body (POST with apikey reaches the server)", async () => {
  const server = await startEcho();
  const port = server.address().port;
  try {
    const res = await fetchWithRetry(`http://127.0.0.1:${port}/datadump.php`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "apikey=TEST&countrycode=NOR",
      timeoutMs: 5000,
      tries: 1,
    });
    assert.equal(res.status, 200, `a POST with a body must not 401 (got ${res.status})`);
    const text = await res.text();
    assert.equal(text, "echo:POST:apikey=TEST&countrycode=NOR");
  } finally {
    server.close();
  }
});

test("fetchWithRetry still works with headers only (GET, no body)", async () => {
  // A GET with no body is legitimate (most providers use it); the helper must
  // not fabricate a body — and a server that requires none answers 200.
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(`echo:${req.method}:${JSON.stringify({ hasBody: req.headers["content-length"] ? "yes" : "no" })}`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    const res = await fetchWithRetry(`http://127.0.0.1:${port}/x`, {
      headers: { accept: "application/json" },
      timeoutMs: 5000,
      tries: 1,
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.startsWith("echo:GET:"), `expected a GET, got ${text}`);
  } finally {
    server.close();
  }
});

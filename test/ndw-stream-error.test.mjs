#!/usr/bin/env node
// ndw-ocpi stream-error tests (issue-120).
//
// The NL sync hung for 63+ minutes on the first deploy: the pod had received
// the ENTIRE 17.48 MB gzip body (rchar > content-length, origin socket
// already closed), but the process sat in epoll with 0 CPU and an empty log.
// The close had been signalled as an ERROR on the web body (a TCP reset
// instead of a clean FIN on the egress), and Readable.fromWeb does NOT
// propagate that error into a piped destination — so the piped gunzip stream
// never ended and the `for await` loop waited forever. The pre-fix code
// captured the error in sourceErr and cancelled the body, but never
// terminated the reader.
//
// These tests drive the exported consumeGzippedJson() with a synthetic
// fetch-style response whose body is a controllable web ReadableStream —
// the same surface undici provides — and reproduce that signature exactly:
//   1. complete body, then error-at-close  -> must RECOVER the full data
//      (the incident; pre-fix: hangs forever)
//   2. truncated body, then error          -> must REJECT (fail loudly)
//   3. clean end, no error                 -> must complete normally
// Each test carries a hard timeout, so the pre-fix "hang" reads as a red
// test, not a green silence.

import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { consumeGzippedJson } from "../app/providers/ndw-ocpi.js";

const DOC = [
  { id: 1, party_id: "p1", name: "A", coordinates: { latitude: 52.37, longitude: 4.89 } },
  { id: 2, party_id: "p2", name: "B", coordinates: { latitude: 51.92, longitude: 4.48 } },
];
const BODY = gzipSync(Buffer.from(JSON.stringify(DOC)));

/**
 * Synthetic fetch-style response: a web ReadableStream that enqueues the
 * (possibly truncated) gzip body, then either closes cleanly or errors —
 * `mode`: "ok" | "error-at-close" | "error-mid".
 */
function makeRes({ mode = "ok", truncateAt = BODY.length, errorAfterMs = 50 }) {
  const controllerRef = {};
  const body = new ReadableStream({
    start(controller) {
      controllerRef.controller = controller;
      controller.enqueue(BODY.slice(0, truncateAt));
      if (mode === "ok") controller.close();
      else
        setTimeout(() => {
          controllerRef.controller?.error(new Error("simulated transport reset"));
        }, errorAfterMs);
    },
    cancel(e) {
      /* caller-side cancel after our error — expected in the error modes */
    },
  });
  return {
    status: 200,
    ok: true,
    headers: { get: (k) => (k.toLowerCase() === "content-length" ? String(BODY.length) : null) },
    body,
  };
}

test("complete body + error-at-close recovers the full dataset (the NL incident)", { timeout: 10_000 }, async () => {
  const { locations } = await consumeGzippedJson(makeRes({ mode: "error-at-close" }));
  assert.equal(locations.length, 2, "both objects must survive a reset-signalled close");
  assert.deepEqual(locations.map((l) => l.id), [1, 2]);
});

test("truncated body + error rejects loudly instead of hanging", { timeout: 10_000 }, async () => {
  await assert.rejects(
    consumeGzippedJson(makeRes({ mode: "error-mid", truncateAt: Math.floor(BODY.length / 2) })),
    /reset|unparseable|empty|zlib/,
    "an incomplete body must reject with a reason",
  );
});

test("clean end completes normally (regression guard for the happy path)", { timeout: 10_000 }, async () => {
  const { locations, bodyBytes } = await consumeGzippedJson(makeRes({ mode: "ok" }));
  assert.equal(locations.length, 2);
  assert.equal(bodyBytes, BODY.length, "the byte counter must tally the full gz body");
});

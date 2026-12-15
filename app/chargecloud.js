/**
 * chargecloud Core API client (v1).
 * Docs: https://chargecloud.dev/api/core-api
 *
 * Auth: POST /api/v1/oauth/token -> Bearer JWT, sent on every request.
 * Endpoints used (all paginated, max limit 25):
 *   GET /api/v1/assets/locations
 *   GET /api/v1/assets/chargepoints
 *   GET /api/v1/assets/plugs
 *
 * Env configuration (see README):
 *   CHARGECLOUD_BASE_URL   https://demo.chargecloud.de | https://api.chargecloud.dev
 *   CHARGECLOUD_TENANT
 *   CHARGECLOUD_API_KEY_PUBLIC
 *   CHARGECLOUD_API_KEY_PRIVATE
 *   CHARGECLOUD_CONTEXT    apikey | user (default: apikey)
 */

export class ChargeCloudError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.name = "ChargeCloudError";
    this.status = status;
    this.body = body;
  }
}

const PAGE_LIMIT = 25;

export class ChargeCloudClient {
  constructor({ baseUrl, tenant, publicKey, privateKey, context = "apikey" }) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.tenant = tenant;
    this.publicKey = publicKey;
    this.privateKey = privateKey;
    this.context = context;
    this.token = null;
    this.tokenExpiresAt = 0;
  }

  get configured() {
    return Boolean(this.baseUrl && this.tenant && this.publicKey && this.privateKey);
  }

  /** Fetch a fresh OAuth access token (cached until expiry minus 60s). */
  async getToken(force = false) {
    if (!force && this.token && Date.now() < this.tokenExpiresAt) return this.token;
    const res = await fetch(`${this.baseUrl}/api/v1/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: this.publicKey,
        password: this.privateKey,
        tenant: this.tenant,
        context: this.context,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ChargeCloudError(
        `token request failed: ${res.status} ${body.error || body.errors || JSON.stringify(body)}`,
        { status: res.status, body },
      );
    }
    this.token = body.access_token;
    this.tokenExpiresAt = Date.now() + Number(body.expires_in ?? 3600) * 1000 - 60_000;
    return this.token;
  }

  /** GET one JSON object/array with auth; retries once on 401 (stale token). */
  async get(path, params = {}, _retried = false) {
    const token = await this.getToken();
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 401 && !_retried) {
      this.token = null;
      return this.get(path, params, true);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ChargeCloudError(`${path} failed: ${res.status} ${JSON.stringify(body).slice(0, 300)}`, {
        status: res.status,
        body,
      });
    }
    return body;
  }

  /**
   * Fetch all pages of a list endpoint.
   * chargecloud uses offset pagination (limit/page); page arrays are under a
   * collection key (e.g. "locations"). Stops when a page is shorter than limit
   * or when the collection is empty.
   */
  async listAll(path, extraParams = {}) {
    const out = [];
    let page = 1;
    for (;;) {
      const body = await this.get(path, { ...extraParams, limit: PAGE_LIMIT, page });
      const items =
        body[path.split("/").pop()] ?? // e.g. body.locations, body.chargepoints
        body.data ??
        (Array.isArray(body) ? body : []);
      out.push(...items);
      if (items.length < PAGE_LIMIT) return out;
      const pagination = body.pagination ?? body.meta?.pagination;
      if (pagination?.total_pages && page >= pagination.total_pages) return out;
      page++;
      if (page > 10_000) throw new ChargeCloudError("pagination runaway");
    }
  }
}

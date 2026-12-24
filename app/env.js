/**
 * Optional local secrets loader.
 *
 * If a `.env` file exists at the repository root, load it into process.env —
 * WITHOUT overriding variables the deployment already set (docker-compose /
 * Helm / CI win over the file). The file is git-ignored (see .gitignore and
 * the secrets rule in AGENTS.md): it is where operators put credentials like
 * AT_LADESTELLEN_API_KEY for local dev / single-container runs. When the
 * file is absent (the normal case — most deployments set real env vars)
 * nothing happens.
 *
 * This module must be imported before any provider that reads process.env at
 * module scope, so server.js / sync-country.js list it first.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ENV_FILE = `${ROOT}.env`;

export function loadLocalEnv() {
  try {
    if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  } catch {
    /* unreadable/malformed .env: the deployment's real environment vars
     * are the source of truth — a broken local file must not take the app
     * down (providers that need a key then fail with their own message). */
  }
}

loadLocalEnv();

/**
 * release-notes.js — "What's new" on the sources page (issue-135 / GH #206).
 *
 * The GitHub Release for the deployed version is the single source of truth:
 * the page fetches its own release body from the GitHub API when loaded and
 * renders it. No repo file to keep in sync, no build-time fetch, and the
 * per-release work is exactly the `gh release create` the release process
 * already performs.
 *
 * Hard requirements (public UI, issue-103):
 *   • the GitHub API response is untrusted — every fragment is built through
 *     textContent / safe properties; the ONLY injected markup is a link, with
 *     href whitelisted to github.com/<owner>/<repo> paths.
 *   • failure (network, rate limit, release deleted, no version known) leaves
 *     the section hidden. A notes hiccup must never break the sources page
 *     or add console noise a visitor would file as a bug.
 *   • markdown-lite, the only constructs release bodies actually use:
 *     **bold**, *italic*, `code`, [text](url) links (github-only), and
 *     "- " bullets grouped into <ul>. Headers and plain text become list
 *     items with a subtle lead styling.
 *   • version = "v" + /api/status.version (or /version.json), the same two
 *     sources the footer already reads.
 */
(function (root) {
  "use strict";

  var OWNER = "Nokius";
  var REPO = "highpower-chargermap";
  var API = "https://api.github.com/repos/" + OWNER + "/" + REPO + "/releases/tags/";

  var state = { version: null, body: null, error: null, rendered: false };

  function isGithubHref(href) {
    if (typeof href !== "string" || !href) return null;
    var m;
    if (href.indexOf("..") !== -1) return null; // path traversal — never a page
    if ((m = href.match(/^https:\/\/github\.com\/[A-Za-z0-9_.\/-]+$/))) return m[0];
    if (href[0] === "/" && (m = href.match(/^\/[A-Za-z0-9_.\/-]+$/))) return "https://github.com" + m[0];
    return null; // everything else — drop the anchor, keep the text
  }

  /** Inline markdown-lite → array of {text} / {text,href} / {text,fmt} tokens. */
  function inlineTokens(s) {
    var tokens = [];
    // one pass over the inline constructs, left to right
    var re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;
    var last = 0;
    var m;
    while ((m = re.exec(s))) {
      if (m.index > last) tokens.push({ text: s.slice(last, m.index) });
      if (m[1] != null) tokens.push({ text: m[1], fmt: "strong" });
      else if (m[2] != null) tokens.push({ text: m[2], fmt: "em" });
      else if (m[3] != null) tokens.push({ text: m[3], fmt: "code" });
      else {
        var href = isGithubHref(m[5]);
        if (href) tokens.push({ text: m[4], href: href });
        else tokens.push({ text: m[4] });
      }
      last = re.lastIndex;
    }
    if (last < s.length) tokens.push({ text: s.slice(last) });
    return tokens;
  }

  /**
   * Render a release body into the section: one uniform list ("- " lines
   * and ordinary text lines both become <li>) + a changelog link.
   * Everything goes through textContent / setAttribute — no innerHTML.
   */
  function buildList(container, lines) {
    var ul = document.createElement("ul");
    ul.className = "rn-list";
    lines.forEach(function (line) {
      var tokens = inlineTokens(line);
      var li = document.createElement("li");
      tokens.forEach(function (t) {
        if (t.href) {
          var a = document.createElement("a");
          a.textContent = t.text;
          a.href = t.href;
          a.target = "_blank";
          a.rel = "noopener";
          li.appendChild(a);
        } else if (t.fmt === "strong") {
          var b = document.createElement("strong");
          b.textContent = t.text;
          li.appendChild(b);
        } else if (t.fmt === "em") {
          var i = document.createElement("em");
          i.textContent = t.text;
          li.appendChild(i);
        } else if (t.fmt === "code") {
          var c = document.createElement("code");
          c.textContent = t.text;
          li.appendChild(c);
        } else {
          li.appendChild(document.createTextNode(t.text));
        }
      });
      ul.appendChild(li);
    });
    container.appendChild(ul);
  }

  /** Render a release body into the section. Returns false for an empty body. */
  function render(section, version, body) {
    if (typeof document === "undefined") return false;
    if (!body || !body.trim()) return false;

    // version chip next to the heading
    var h2 = section.querySelector("h2");
    h2.textContent = "What’s new";
    var chip = document.createElement("span");
    chip.className = "rn-version";
    chip.textContent = version;
    h2.appendChild(chip);

    var bodyDiv = section.querySelector(".rn-body");
    while (bodyDiv.firstChild) bodyDiv.removeChild(bodyDiv.firstChild);

    // release bodies are the changelog's "For users" text, written as
    // WRAPPED lines (~72 chars) in CHANGELOG.md. So a logical bullet spans
    // several physical lines: a block starts at a bullet marker (or at a
    // plain line after a blank line) and every following non-blank line
    // until the next marker or blank line continues it. Rendering one <li>
    // per physical line — the pre-0.7.9 behaviour — turned 5 bullets into
    // ~20 one-line fragments (issue-153/#230).
    var blocks = [];
    var cur = null;
    body.split(/\r?\n/).forEach(function (raw) {
      var l = raw.trim();
      if (!l) { cur = null; return; } // blank line: block boundary
      if (l[0] === "#" || l[0] === "!" || l[0] === ">") { cur = null; return; } // title, images, quotes
      var isBullet = /^[-•*+]\s+/.test(l);
      var content = l.replace(/^[-•*+]\s+/, "");
      if (isBullet || cur === null) {
        cur = [content];
        blocks.push(cur);
      } else {
        cur.push(content); // wrapped continuation of the open block
      }
    });
    var lines = blocks.map(function (b) { return b.join(" "); });

    if (lines.length) buildList(bodyDiv, lines);

    // footer link — only if the body didn't already link the changelog.
    // Check the raw body for the file path, not the rendered text for the
    // word: "…with a link to the full changelog" is prose, not a link, and
    // the word match suppressed the footer on the real v0.7.6 notes.
    if (body.indexOf("CHANGELOG.md") === -1) {
      var p = document.createElement("p");
      p.className = "rn-link";
      var a = document.createElement("a");
      a.textContent = "Full changelog for this version →";
      a.href = "https://github.com/" + OWNER + "/" + REPO + "/blob/" + version + "/CHANGELOG.md";
      a.target = "_blank";
      a.rel = "noopener";
      p.appendChild(a);
      bodyDiv.appendChild(p);
    }

    section.classList.remove("rn-hidden");
    section.setAttribute("data-rn-version", version);
    return true;
  }

  function hide() {
    if (typeof document === "undefined") return;
    var section = document.querySelector(".sources .rn");
    if (section) {
      section.classList.add("rn-hidden");
      section.setAttribute("data-rn-version", "");
    }
  }

  async function updateReleaseNotes() {
    if (typeof document === "undefined") return;
    var section = document.querySelector(".sources .rn");
    if (!section) return;

    // version: /api/status (Node) first, /version.json (baked tag) second
    var version = "";
    try {
      var r = await fetch("/api/status", { cache: "no-store" });
      if (r.ok) {
        var d = await r.json();
        version = String(d.version || "").replace(/^v/, "");
      }
    } catch (e) { /* no API — try the baked file */ }
    if (!version) {
      try {
        var r2 = await fetch("/version.json", { cache: "no-store" });
        if (r2.ok) version = String((await r2.json()).version || "").replace(/^v/, "");
      } catch (e) { /* dev with no version → hidden */ }
    }
    if (!version) { hide(); state.error = "no version"; return; }
    version = "v" + version;

    try {
      var res = await fetch(API + encodeURIComponent(version), { cache: "no-store" });
      if (res.status === 404) { hide(); state.error = "no release for " + version; return; }
      if (!res.ok) { hide(); state.error = "http " + res.status; return; }
      var rel = await res.json();
      state.version = version;
      state.body = rel.body || "";
      if (!render(section, version, rel.body || "")) { hide(); state.error = "empty release body"; }
      state.rendered = true;
    } catch (e) {
      hide();
      state.error = String(e && e.message || e);
    }
  }

  root.releaseNotes = {
    state,
    render,
    isGithubHref,
    inlineTokens,
    update: updateReleaseNotes,
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", updateReleaseNotes);
    } else {
      updateReleaseNotes();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);

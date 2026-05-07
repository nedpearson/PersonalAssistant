/**
 * Standalone production server for Expo static builds.
 *
 * Serves the output of build.js (static-build/) with two special routes:
 * - GET / or /manifest with expo-platform header → platform manifest JSON
 * - GET / without expo-platform → landing page HTML
 * Everything else falls through to static file serving from ./static-build/.
 *
 * Dependencies: qrcode (for server-side QR generation); http, fs, path, crypto
 * from Node.js built-ins.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const QRCode = require("qrcode");

const STATIC_ROOT = path.resolve(__dirname, "..", "static-build");
const TEMPLATE_PATH = path.resolve(__dirname, "templates", "landing-page.html");
const basePath = (process.env.BASE_PATH || "/").replace(/\/+$/, "");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".map": "application/json",
};

function getAppName() {
  try {
    const appJsonPath = path.resolve(__dirname, "..", "app.json");
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf-8"));
    return appJson.expo?.name || "App Landing Page";
  } catch {
    return "App Landing Page";
  }
}

function serveManifest(platform, res) {
  const manifestPath = path.join(STATIC_ROOT, platform, "manifest.json");

  if (!fs.existsSync(manifestPath)) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(
      JSON.stringify({ error: `Manifest not found for platform: ${platform}` }),
    );
    return;
  }

  const manifest = fs.readFileSync(manifestPath, "utf-8");
  res.writeHead(200, {
    "content-type": "application/json",
    "expo-protocol-version": "1",
    "expo-sfv-version": "0",
  });
  res.end(manifest);
}

/**
 * Escape a string for safe insertion into an HTML attribute or text context.
 * Replaces &, <, >, ", ', and ` with their HTML entities.
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/`/g, "&#x60;");
}

/**
 * Escape a string for safe insertion inside a JavaScript string literal
 * (single- or double-quoted). Escapes backslash, quotes, and line terminators.
 */
function escapeJsString(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Derive the canonical host from server-controlled environment variables only.
 * Never trusts X-Forwarded-Host or Host headers — both are attacker-controllable.
 *
 * Resolution order:
 *   1. REPLIT_DOMAINS (comma-separated list of production domains; use first)
 *   2. APP_URL (parse host from the configured app URL)
 *   3. Hard-coded fallback — "localhost" so the page renders but links are safe
 */
function getTrustedHost() {
  if (process.env.REPLIT_DOMAINS) {
    const first = process.env.REPLIT_DOMAINS.split(",")[0].trim();
    if (first) return first;
  }
  if (process.env.APP_URL) {
    try {
      return new URL(process.env.APP_URL).host;
    } catch {
      // malformed APP_URL — fall through
    }
  }
  return "localhost";
}

async function serveLandingPage(_req, res, landingPageTemplate, appName) {
  const host = getTrustedHost();
  const protocol = "https";
  const baseUrl = `${protocol}://${host}`;

  const deepLink = `exps://${host}`;

  // Generate QR code as a base64 data URI server-side so no third-party
  // scripts are needed on the page.
  let qrDataUrl = "";
  try {
    qrDataUrl = await QRCode.toDataURL(deepLink, {
      width: 200,
      errorCorrectionLevel: "H",
      color: { dark: "#333333", light: "#ffffff" },
    });
  } catch {
    // Non-fatal: QR section simply shows a broken image placeholder.
  }

  // Per-request nonce for the Content-Security-Policy header.  The same value
  // is injected into the inline <script> nonce attribute so browsers accept it
  // while rejecting any other script source (including remote CDN URLs).
  const nonce = crypto.randomBytes(16).toString("base64url");

  // The template uses two distinct placeholder names so each context gets the
  // correct escaping without any guessing:
  //   EXPS_URL_HTML_PLACEHOLDER — inside an HTML attribute (href="exps://...")
  //   EXPS_URL_JS_PLACEHOLDER   — inside a JS string literal ("exps://...")
  const html = landingPageTemplate
    .replace(/BASE_URL_PLACEHOLDER/g, escapeHtml(baseUrl))
    .replace(/EXPS_URL_HTML_PLACEHOLDER/g, escapeHtml(host))
    .replace(/EXPS_URL_JS_PLACEHOLDER/g, escapeJsString(host))
    .replace(/APP_NAME_PLACEHOLDER/g, escapeHtml(appName))
    .replace(/QR_CODE_DATA_PLACEHOLDER/g, qrDataUrl)
    .replace(/SCRIPT_NONCE_PLACEHOLDER/g, escapeHtml(nonce));

  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    // Strict CSP: only same-origin resources and the one nonced inline script.
    // External script sources (e.g. CDN URLs) are blocked by default-src 'none'.
    "content-security-policy": [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      "style-src 'unsafe-inline'",
      "img-src data:",
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join("; "),
  });
  res.end(html);
}

function serveStaticFile(urlPath, res) {
  const safePath = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const filePath = path.join(STATIC_ROOT, safePath);

  if (!filePath.startsWith(STATIC_ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { "content-type": contentType });
  res.end(content);
}

const landingPageTemplate = fs.readFileSync(TEMPLATE_PATH, "utf-8");
const appName = getAppName();

// Warn at startup if host cannot be resolved from server-controlled env vars.
// Deep links on the landing page will fall back to "localhost" and may not work.
if (!process.env.REPLIT_DOMAINS && !process.env.APP_URL) {
  console.warn(
    "[serve] WARNING: Neither REPLIT_DOMAINS nor APP_URL is set. " +
      "Landing-page deep links will use 'localhost' as the host. " +
      "Set REPLIT_DOMAINS or APP_URL in production for correct Expo Go deep links.",
  );
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url || "/", `http://${req.headers.host}`);
  } catch (_) {
    res.writeHead(400, { "content-type": "text/plain" });
    res.end("Bad Request");
    return;
  }
  let pathname = url.pathname;

  if (basePath && pathname.startsWith(basePath)) {
    pathname = pathname.slice(basePath.length) || "/";
  }

  if (pathname === "/" || pathname === "/manifest") {
    const platform = req.headers["expo-platform"];
    if (platform === "ios" || platform === "android") {
      return serveManifest(platform, res);
    }

    if (pathname === "/") {
      serveLandingPage(req, res, landingPageTemplate, appName).catch(() => {
        if (!res.headersSent) {
          res.writeHead(500, { "content-type": "text/plain" });
          res.end("Internal Server Error");
        }
      });
      return;
    }
  }

  serveStaticFile(pathname, res);
});

const port = parseInt(process.env.PORT || "3000", 10);
server.listen(port, "0.0.0.0", () => {
  console.log(`Serving static Expo build on port ${port}`);
});

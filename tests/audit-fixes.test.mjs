import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const INDEX_PATH = path.join(REPO_ROOT, "index.js");
const GITIGNORE_PATH = path.join(REPO_ROOT, ".gitignore");
const INDEX_SRC = fs.readFileSync(INDEX_PATH, "utf8");

function sliceBetween(startMarker, endMarker) {
  const start = INDEX_SRC.indexOf(startMarker);
  assert.notEqual(start, -1, `Could not find start marker: ${startMarker}`);
  const end = INDEX_SRC.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `Could not find end marker: ${endMarker}`);
  return INDEX_SRC.slice(start, end);
}

test("syntax check: node --check index.js passes cleanly", () => {
  execFileSync(process.execPath, ["--check", INDEX_PATH], { stdio: "pipe" });
});

test("static security & hygiene assertions on index.js and .gitignore", () => {
  // Fix 1: no unverified remote CDN marked fetch or new Function loader
  assert.equal(INDEX_SRC.includes("cdn.jsdelivr.net/npm/marked"), false);
  assert.equal(INDEX_SRC.includes("function loadMarkedIsolated"), false);

  // Fix 2: no plaintext st_chatu8_sd_auth console.log
  assert.equal(/console\.\w+\([^)]*st_chatu8_sd_auth/.test(INDEX_SRC), false);

  // Fix 5: no hardcoded TOTP secret and no plaintext HTTP TTS proxy fallback
  assert.equal(INDEX_SRC.includes("EFPCO3YIHIXUYTCD"), false);
  assert.match(INDEX_SRC, /TOTP_SECRET:\s*""/);
  assert.equal(INDEX_SRC.includes("http://5.45.99.149:8075/tts"), false);

  // Fix 7: consolidated update checker pointing to fork origin/main
  assert.equal(INDEX_SRC.includes("function checkForUpdates2"), false);
  assert.equal(INDEX_SRC.includes("raw.githubusercontent.com/damoshen123/st-chatu8"), false);
  assert.equal(
    INDEX_SRC.includes("https://raw.githubusercontent.com/imaginaryfriend1208-gif/st-chatu8/main/manifest.json"),
    true
  );
  assert.equal(
    INDEX_SRC.includes('REINSTALL_GIT_URL = "https://github.com/imaginaryfriend1208-gif/st-chatu8.git"'),
    true
  );

  // Fix 3 wiring: auto-refresh called on startup and SD tab activation
  assert.match(INDEX_SRC, /loadSettingsIntoUI\(\);\s*maybeAutoRefreshVenoStyles\(settings2\);/);
  assert.match(INDEX_SRC, /else if \(tabId === "sd"\)\s*\{\s*maybeAutoRefreshVenoStyles\(settings2\);/);
  assert.match(INDEX_SRC, /else if \(lastTabId === "sd"\)\s*\{\s*maybeAutoRefreshVenoStyles\(settings2\);/);

  // .gitignore covers stray logs, env, local agent dirs, and user scratch files
  assert.equal(fs.existsSync(GITIGNORE_PATH), true);
  const gi = fs.readFileSync(GITIGNORE_PATH, "utf8");
  for (const entry of ["debug.log", ".env*", ".claude/", ".zcode/", ".codegraph/", "Roxie-Tracker-Dark.txt"]) {
    assert.equal(gi.includes(entry) || (entry === ".env*" && gi.includes(".env.*")), true, `.gitignore missing ${entry}`);
  }
});

test("Markdown renderer: local offline loadMarked() + strict XSS and URL sanitization", async () => {
  const mdBlock = sliceBetween("// utils/assistant/assistantUtils.js", "function renderThinkingPanel(");
  let markedLoaded = false;
  let markedLoadPromise = null;
  let fetchCalled = false;

  const ctx = vm.createContext({
    window: {},
    console,
    setMarkedLoaded(v) { markedLoaded = v; },
    setMarkedLoadPromise(v) { markedLoadPromise = v; },
    fetch() { fetchCalled = true; throw new Error("fetch must not be called by loadMarked"); }
  });
  vm.runInContext(mdBlock, ctx);

  await ctx.loadMarked();
  assert.equal(markedLoaded, true);
  assert.equal(markedLoadPromise, null);
  assert.equal(fetchCalled, false);

  // Safe markdown formatting
  const benign = ctx.renderMarkdown("# Title\n\n**Bold** and `<code>` and [docs](https://example.com/path?a=1&b=2)");
  assert.match(benign, /<h1>Title<\/h1>/);
  assert.match(benign, /<strong>Bold<\/strong>/);
  assert.match(benign, /<code>&lt;code&gt;<\/code>/);
  assert.match(benign, /<a href="https:\/\/example\.com\/path\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">docs<\/a>/);

  // XSS payloads in renderMarkdown
  const xssInputs = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)></svg>',
    '<iframe src="https://evil.test"></iframe>',
    '[click](javascript:alert(1))',
    '[click](java&#x09;script:alert(1))',
    '[click](vbscript:msgbox(1))',
    '[click](data:text/html,<script>alert(1)</script>)',
    '![alt](javascript:alert(1))'
  ];
  for (const payload of xssInputs) {
    const out = ctx.renderMarkdown(payload);
    assert.equal(/<(?:script|iframe|svg|style|img|a)\b/i.test(out), false, `unsafe live HTML tag leaked for: ${payload} -> ${out}`);
    assert.equal(/<[^>]*\bon\w+\s*=/i.test(out), false, `live event handler attr leaked for: ${payload} -> ${out}`);
    assert.equal(/<[^>]*\b(?:href|src)\s*=\s*["']?\s*(?:javascript|vbscript|data):/i.test(out), false, `unsafe URL attr leaked for: ${payload} -> ${out}`);
  }

  // Direct HTML sanitizer defense-in-depth (nested tags, slash-separated attrs, control-char URLs)
  const dirtyHtml = [
    '<scr<script>ipt>alert(1)</scr</script>ipt>',
    '<style>body{display:none}</style>',
    '<img/src="https://example.com/ok.png"/onerror="alert(1)">',
    '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
    '<a href="java&#x0a;script:alert(1)" onclick="alert(2)">bad</a>',
    '<a href="https://example.com" style="color:red">good</a>'
  ].join("");
  const cleaned = ctx.sanitizeMarkdownHtml(dirtyHtml);
  assert.equal(/<script\b/i.test(cleaned), false);
  assert.equal(/<style\b/i.test(cleaned), false);
  assert.equal(/\bon\w+\s*=/i.test(cleaned), false);
  assert.equal(/\bstyle\s*=/i.test(cleaned), false);
  assert.equal(/javascript:/i.test(cleaned), false);
  assert.equal(/data:/i.test(cleaned), false);
  assert.match(cleaned, /<img src="https:\/\/example\.com\/ok\.png">/);
  assert.match(cleaned, /<a href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer">good<\/a>/);
});

test("configBrowseAPI: recursive secret redaction + prototype pollution guards", () => {
  const apiBlock = sliceBetween("// utils/configHelper/configBrowseAPI.js", "  const isLLMConfig =");
  const wrappedBlock = `${apiBlock}\n  return "ok";\n}`;

  const extensionName = "st-chatu8";
  const settings = {
    mode: "sd",
    sdUrl: "http://127.0.0.1:7860",
    st_chatu8_sd_auth: "admin:supersecret",
    novelaiApi: "pst-novelai-secret-key",
    runninghub_apiKey: "rh-secret-123",
    current_llm_profile: "default",
    llm_profiles: {
      default: {
        name: "Default",
        max_tokens: 4096,
        enable_max_tokens: true,
        api_key: "sk-live-secret-key",
        vertex_credentials: {
          type: "service_account",
          project_id: "my-gcp-project",
          private_key_id: "keyid123",
          private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0\n-----END PRIVATE KEY-----\n",
          client_email: "svc@my-gcp-project.iam.gserviceaccount.com"
        }
      }
    },
    banana: {
      apiKey: "banana-secret-key",
      model: "gemini-pro"
    },
    customNotes: "-----BEGIN RSA PRIVATE KEY-----\nABC123\n-----END RSA PRIVATE KEY-----"
  };

  let saved = 0;
  const ctx = vm.createContext({
    extensionName,
    extension_settings105: { [extensionName]: settings },
    ConfigDescriptions: {},
    saveSettingsDebounced69() { saved += 1; },
    document: { dispatchEvent() {} },
    CustomEvent: class CustomEvent { constructor(t, d) { this.type = t; this.detail = d?.detail; } },
    window: {},
    console
  });
  vm.runInContext(wrappedBlock, ctx);

  // Nested object reads must recursively redact secrets while keeping benign keys intact
  const profilesOut = ctx.readConfigPath("llm_profiles");
  assert.equal(profilesOut.includes("sk-live-secret-key"), false);
  assert.equal(profilesOut.includes("BEGIN PRIVATE KEY"), false);
  assert.equal(profilesOut.includes("svc@my-gcp-project.iam.gserviceaccount.com"), false);
  assert.equal(profilesOut.includes("keyid123"), false);
  assert.equal(profilesOut.includes("[REDACTED]"), true);
  assert.equal(profilesOut.includes('"max_tokens": 4096'), true);
  assert.equal(profilesOut.includes('"enable_max_tokens": true'), true);

  // Direct read of vertex_credentials and private_key must redact
  const vertexOut = ctx.readConfigPath("llm.vertex_credentials");
  assert.equal(vertexOut.includes("BEGIN PRIVATE KEY"), false);
  assert.equal(vertexOut.includes("svc@my-gcp-project"), false);
  assert.equal(vertexOut.includes("[REDACTED]"), true);

  const pkLeaf = ctx.readConfigPath("llm.vertex_credentials.private_key");
  assert.equal(pkLeaf.includes("BEGIN PRIVATE KEY"), false);
  assert.equal(pkLeaf.includes("[REDACTED]"), true);

  const bananaOut = ctx.readConfigPath("banana");
  assert.equal(bananaOut.includes("banana-secret-key"), false);
  assert.equal(bananaOut.includes('"model": "gemini-pro"'), true);

  // PEM key under non-secret key name is still redacted
  const notesOut = ctx.readConfigPath("customNotes");
  assert.equal(notesOut.includes("ABC123"), false);
  assert.equal(notesOut.includes("[REDACTED]"), true);

  // browseConfigPath redacts root & nested secrets
  const browseRoot = ctx.browseConfigPath("");
  assert.equal(browseRoot.includes("admin:supersecret"), false);
  assert.equal(browseRoot.includes("pst-novelai-secret-key"), false);
  assert.equal(browseRoot.includes("rh-secret-123"), false);

  const browseVertex = ctx.browseConfigPath("llm.vertex_credentials");
  assert.equal(browseVertex.includes("BEGIN PRIVATE KEY"), false);
  assert.equal(browseVertex.includes("svc@my-gcp-project"), false);

  // Prototype-key guards in resolveConfigPath and writeConfigPath
  for (const badPath of ["__proto__", "constructor", "prototype", "banana.__proto__", "llm_profiles.default.constructor"]) {
    const res = ctx.resolveConfigPath(badPath);
    assert.ok(res.error && res.error.includes("forbidden"), `resolveConfigPath must block ${badPath}`);
    const wres = ctx.writeConfigPath(badPath, "pwned");
    assert.ok(wres.includes("forbidden"), `writeConfigPath must block ${badPath}`);
  }
  assert.equal(({}).polluted, undefined);

  // Nested __proto__ stripped from object written via writeConfigPath
  const crafted = JSON.parse('{"name":"Test","__proto__":{"polluted":true}}');
  const writeOk = ctx.writeConfigPath("llm_profiles.custom", crafted);
  assert.equal(writeOk, "ok");
  assert.equal(saved, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(settings.llm_profiles.custom, "__proto__"), false);
  assert.equal(({}).polluted, undefined);
});

test("Settings export/import: sanitized default export + validated allowlisted import", () => {
  const helperBlock = sliceBetween("var FORBIDDEN_CONFIG_KEYS =", "function resolveConfigPath(");
  const generalBlock = sliceBetween("var EXTRA_ALLOWED_SETTINGS_KEYS =", "function showSettingsExportChoiceModal(");

  const defaults = {
    mode: "comfyui",
    sdUrl: "http://localhost:7860",
    st_chatu8_sd_auth: "",
    novelaiApi: "000000",
    runninghub_apiKey: "",
    llm_profiles: {},
    max_tokens: 2048
  };
  const ctx = vm.createContext({ defaultSettings: defaults });
  vm.runInContext(helperBlock + "\n" + generalBlock, ctx);

  const userSettings = {
    mode: "sd",
    sdUrl: "http://127.0.0.1:7860",
    st_chatu8_sd_auth: "user:pass123",
    novelaiApi: "pst-real-key",
    runninghub_apiKey: "rh-real-key",
    max_tokens: 4096,
    llm_profiles: {
      default: {
        api_key: "sk-secret",
        vertex_credentials: { private_key: "-----BEGIN PRIVATE KEY-----\nXYZ\n-----END PRIVATE KEY-----", client_email: "a@b.iam.gserviceaccount.com" }
      }
    }
  };

  assert.equal(ctx.hasSensitiveCredentials(userSettings), true);

  const stripped = ctx.prepareExportSettings(userSettings, false);
  assert.equal(stripped.mode, "sd");
  assert.equal(stripped.max_tokens, 4096);
  assert.equal(stripped.st_chatu8_sd_auth, "");
  assert.equal(stripped.novelaiApi, "");
  assert.equal(stripped.runninghub_apiKey, "");
  assert.equal(stripped.llm_profiles.default.api_key, "");
  assert.equal(stripped.llm_profiles.default.vertex_credentials.private_key, "");
  assert.equal(stripped.llm_profiles.default.vertex_credentials.client_email, "");

  const kept = ctx.prepareExportSettings(userSettings, true);
  assert.equal(kept.st_chatu8_sd_auth, "user:pass123");

  // Import validation rejects non-objects, arrays, and objects with no recognized keys
  assert.throws(() => ctx.sanitizeImportedSettings(null, userSettings, defaults), /plain object/);
  assert.throws(() => ctx.sanitizeImportedSettings(["mode"], userSettings, defaults), /plain object/);
  assert.throws(() => ctx.sanitizeImportedSettings({ totallyUnknown: 1 }, userSettings, defaults), /no recognized/);

  // Import allowlist drops unknown keys and strips __proto__/constructor/prototype at every depth
  const rawJson = JSON.parse('{"mode":"sd","evilExtra":123,"__proto__":{"polluted":true},"llm_profiles":{"p1":{"constructor":{"bad":1},"api_key":"k"}}}');
  const { sanitized, skippedKeys } = ctx.sanitizeImportedSettings(rawJson, userSettings, defaults);
  assert.equal(sanitized.mode, "sd");
  assert.equal("evilExtra" in sanitized, false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.llm_profiles.p1, "constructor"), false);
  assert.equal(skippedKeys.includes("evilExtra"), true);
  assert.equal(({}).polluted, undefined);
});

test("VenoStyle: startup reload preserves sd_veno_style_id and auto-refreshes capability/styles", async () => {
  const venoBlock = sliceBetween("var venoStyleRuntime = {", "async function getSDMode(");
  const extensionName = "st-chatu8";

  function makeSelectEl() {
    return {
      options: [],
      value: "",
      set innerHTML(_v) { this.options = []; },
      appendChild(opt) { this.options.push(opt); }
    };
  }
  const elements = {
    venoStyleScopeRow: { style: { display: "" } },
    venoStyleSelectRow: { style: { display: "" } },
    venoStyleStatusRow: { style: { display: "" } },
    sd_veno_style_scope: { value: "mine" },
    sd_veno_style_id: makeSelectEl(),
    sd_veno_style_status: { textContent: "" }
  };

  const settings = {
    mode: "sd",
    client: "browser",
    sdUrl: "http://127.0.0.1:7860",
    st_chatu8_sd_auth: "user:pw",
    sd_veno_style_scope: "mine",
    sd_veno_style_id: "style-cyber-01"
  };

  let fetchHandler = async () => { throw new Error("unexpected fetch"); };
  const ctx = vm.createContext({
    extensionName,
    extension_settings3: { [extensionName]: settings },
    getsdAuth: () => "Basic dXNlcjpwdw==",
    AbortController,
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: () => ({ value: "", textContent: "", title: "" })
    },
    fetch: (...args) => fetchHandler(...args),
    console
  });
  vm.runInContext(venoBlock, ctx);

  // 1. Startup renderVenoStyleControls BEFORE styles load must NOT wipe saved sd_veno_style_id
  ctx.renderVenoStyleControls();
  assert.equal(settings.sd_veno_style_id, "style-cyber-01");
  assert.equal(elements.sd_veno_style_id.value, "style-cyber-01");

  // 2. Transient network failure during refresh must NOT wipe saved sd_veno_style_id
  fetchHandler = async () => { throw new Error("ECONNREFUSED"); };
  await ctx.maybeAutoRefreshVenoStyles(settings);
  assert.equal(settings.sd_veno_style_id, "style-cyber-01");

  // 3. Transient HTTP 503 on /api/v1/styles must NOT wipe saved sd_veno_style_id
  fetchHandler = async (url) => {
    if (url.includes("/sdapi/v1/options")) {
      return { ok: true, json: async () => ({ veno_style_support: true, veno_styles_endpoint: "/api/v1/styles" }) };
    }
    return { ok: false, status: 503, text: async () => "temporarily unavailable" };
  };
  await ctx.maybeAutoRefreshVenoStyles(settings);
  assert.equal(settings.sd_veno_style_id, "style-cyber-01");

  // 4. Successful auto-refresh with matching style activates VenoStyle and keeps ID
  fetchHandler = async (url) => {
    if (url.includes("/sdapi/v1/options")) {
      return { ok: true, json: async () => ({ veno_style_support: true, veno_styles_endpoint: "/api/v1/styles" }) };
    }
    return {
      ok: true,
      json: async () => ({ styles: [{ id: "style-cyber-01", name: "Cyber" }, { id: "style-ink-02", name: "Ink" }] })
    };
  };
  const okRes = await ctx.maybeAutoRefreshVenoStyles(settings);
  assert.equal(okRes.supported, true);
  assert.equal(settings.sd_veno_style_id, "style-cyber-01");
  assert.equal(ctx.isVenoStyleActiveForConnection(settings, "http://127.0.0.1:7860"), true);

  // 5. Successful refresh confirming style was deleted on server DOES clear stale ID
  fetchHandler = async (url) => {
    if (url.includes("/sdapi/v1/options")) {
      return { ok: true, json: async () => ({ veno_style_support: true, veno_styles_endpoint: "/api/v1/styles" }) };
    }
    return { ok: true, json: async () => ({ styles: [{ id: "style-ink-02", name: "Ink" }] }) };
  };
  await ctx.refreshVenoStylesList();
  assert.equal(settings.sd_veno_style_id, "");

  // 6. Auto-refresh skips when client === "jiuguan" or mode !== "sd"
  let skipFetchCount = 0;
  fetchHandler = async () => { skipFetchCount += 1; return { ok: true, json: async () => ({}) }; };
  assert.equal(ctx.maybeAutoRefreshVenoStyles({ ...settings, client: "jiuguan" }), null);
  assert.equal(ctx.maybeAutoRefreshVenoStyles({ ...settings, mode: "comfyui" }), null);
  assert.equal(skipFetchCount, 0);
});

test("updateStegoImage: uploads before any delete and surfaces errors without destroying old index", async () => {
  const stegoBlock = sliceBetween("async function updateStegoImage(", "var objectStoreName,");
  const extensionName = "st-chatu8";
  const calls = [];
  let uploadBehavior = async () => ({
    ok: true,
    json: async () => ({ path: "user/images/chatu8List/stego.png" })
  });

  const ctx = vm.createContext({
    extensionName,
    STEGO_FOLDER: "chatu8List",
    STEGO_FILENAME: "stego",
    extension_settings: { [extensionName]: { jiuguanStorage: { a: { images: ["1.png"] } } } },
    ImageSteganography: class { async encode() { return "data:image/png;base64,AAAA"; } },
    getRequestHeaders: () => ({}),
    window: { token: "tok" },
    console,
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body });
      if (url === "/api/images/upload") return uploadBehavior(body);
      if (url === "/api/images/delete") return { ok: true };
      throw new Error("unexpected url " + url);
    }
  });
  vm.runInContext(stegoBlock, ctx);

  // 1. Upload failure must NEVER call /api/images/delete and must reject by default
  uploadBehavior = async () => ({ ok: false, status: 500, statusText: "Server Error" });
  await assert.rejects(() => ctx.updateStegoImage(), /Upload failed: 500/);
  assert.deepEqual(calls.map((c) => c.url), ["/api/images/upload"]);

  // 2. Normal upload writes canonical path with zero deletes
  calls.length = 0;
  uploadBehavior = async () => ({
    ok: true,
    json: async () => ({ path: "user/images/chatu8List/stego.png" })
  });
  const savedPath = await ctx.updateStegoImage();
  assert.equal(savedPath, "user/images/chatu8List/stego.png");
  assert.deepEqual(calls.map((c) => c.url), ["/api/images/upload"]);

  // 3. Collision auto-rename stages backup FIRST, then swaps canonical, then cleans up staging
  calls.length = 0;
  let uploadCount = 0;
  uploadBehavior = async () => {
    uploadCount += 1;
    return {
      ok: true,
      json: async () => ({
        path: uploadCount === 1 ? "user/images/chatu8List/stego_1.png" : "user/images/chatu8List/stego.png"
      })
    };
  };
  const swappedPath = await ctx.updateStegoImage();
  assert.equal(swappedPath, "user/images/chatu8List/stego.png");
  assert.deepEqual(calls.map((c) => c.url), [
    "/api/images/upload",
    "/api/images/delete",
    "/api/images/upload",
    "/api/images/delete"
  ]);
  assert.equal(calls[1].body.path, "user/images/chatu8List/stego.png");
  assert.equal(calls[3].body.path, "user/images/chatu8List/stego_1.png");
});

test("TTS client: omits X-TOTP-Code when TOTP_SECRET is unset and sends it only when user-configured", async () => {
  const ttsBlock = sliceBetween("function getTtsTotpSecret()", "async function getChatServer()");
  const extensionName = "st-chatu8";
  const settings = {};
  const seenHeaders = [];

  const ctx = vm.createContext({
    extensionName,
    extension_settings: { [extensionName]: settings },
    TTS_CONFIG: { TOTP_SECRET: "" },
    TIMEOUT_MS: 5000,
    LB_CACHE_TTL: 60000,
    lbCache: { url: "", expires: 0 },
    AbortSignal,
    getLbServerUrl: () => "https://lb.example.test",
    log() {},
    generateTOTP: async (sec) => `totp-for-${sec}`,
    fetch: async (_url, init) => {
      seenHeaders.push(init.headers);
      return {
        ok: true,
        json: async () => ({ success: true, server: { url: "https://node1.example.test", name: "n1", latency: 10 }, stats: { strategy: "rr" } })
      };
    }
  });
  vm.runInContext(ttsBlock, ctx);

  // Unset secret -> no X-TOTP-Code header
  const url1 = await ctx.getChatServerFromLB();
  assert.equal(url1, "https://node1.example.test");
  assert.equal("X-TOTP-Code" in seenHeaders[0], false);

  // User-configured secret -> X-TOTP-Code header included
  ctx.lbCache = { url: "", expires: 0 };
  settings.tts_totp_secret = "USERBASE32SECRET";
  const url2 = await ctx.getChatServerFromLB();
  assert.equal(url2, "https://node1.example.test");
  assert.equal(seenHeaders[1]["X-TOTP-Code"], "totp-for-USERBASE32SECRET");
});

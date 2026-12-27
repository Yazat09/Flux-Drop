const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

// =============================================================================
// 1. Pure-JS Offline QR Code SVG Generator (Versions 1-5, EC Level L)
// =============================================================================
function gfMul(a, b) {
  let res = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) res ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1d;
    b >>= 1;
  }
  return res;
}
function rsPoly(deg) {
  let poly = [1];
  let root = 1;
  for (let d = 0; d < deg; d++) {
    const nxt = new Array(poly.length + 1).fill(0);
    for (let i = 0; i < poly.length; i++) {
      nxt[i] ^= poly[i];
      nxt[i + 1] ^= gfMul(poly[i], root);
    }
    poly = nxt;
    root = gfMul(root, 2);
  }
  return poly;
}
function rsEncode(data, ecCount) {
  const gen = rsPoly(ecCount);
  const rem = data.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const factor = rem[i];
    if (factor !== 0) {
      for (let j = 1; j < gen.length; j++) rem[i + j] ^= gfMul(gen[j], factor);
    }
  }
  return rem.slice(data.length);
}
const QR_SPECS = {
  1: [21, 19, 7, []],
  2: [25, 34, 10, [6, 18]],
  3: [29, 55, 15, [6, 22]],
  4: [33, 80, 20, [6, 26]],
  5: [37, 108, 26, [6, 30]],
};

function generateQrSvg(text, quiet = 3) {
  const raw = Array.from(Buffer.from(text, "utf8"));
  const n = raw.length;
  let spec = null;
  for (let v = 1; v <= 5; v++) {
    if (n <= QR_SPECS[v][1] - 2) {
      spec = QR_SPECS[v];
      break;
    }
  }
  if (!spec) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>';
  const [size, dataCw, ecCw, align] = spec;
  const bits = [0, 1, 0, 0];
  for (let i = 7; i >= 0; i--) bits.push((n >> i) & 1);
  for (const b of raw) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  const maxBits = dataCw * 8;
  for (let i = 0; i < Math.min(4, maxBits - bits.length); i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    data.push(val);
  }
  const padBytes = [0xec, 0x11];
  let pIdx = 0;
  while (data.length < dataCw) data.push(padBytes[pIdx++ % 2]);
  const ec = rsEncode(data, ecCw);
  const stream = [];
  for (const cw of data.concat(ec)) for (let i = 7; i >= 0; i--) stream.push((cw >> i) & 1);

  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunc = (r, c, v) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = v;
      isFunc[r][c] = true;
    }
  };
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunc(r, c, inOuter && (onBorder || inCenter));
        }
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  for (const r0 of align) {
    for (const c0 of align) {
      if (isFunc[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }
  for (let i = 0; i < 9; i++) if (i !== 6) { setFunc(8, i, false); setFunc(i, 8, false); }
  for (let i = 0; i < 8; i++) { setFunc(8, size - 1 - i, false); setFunc(size - 1 - i, 8, false); }
  setFunc(size - 8, 8, true);

  let bitIdx = 0, col = size - 1, upward = true;
  while (col > 0) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!isFunc[r][c]) {
          grid[r][c] = bitIdx < stream.length ? Boolean(stream[bitIdx]) : false;
          bitIdx++;
        }
      }
    }
    col -= 2;
    upward = !upward;
  }

  const masks = [
    (r, c) => (r + c) % 2 === 0,
    (r, c) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  function fmtBits(maskId) {
    const data5 = (0b01 << 3) | maskId;
    let d = data5 << 10;
    const gen = 0b10100110111;
    for (let i = 14; i >= 10; i--) if (d & (1 << i)) d ^= gen << (i - 10);
    return ((data5 << 10) | d) ^ 0b101010000010010;
  }
  const c1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  const c2 = [[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1]];

  let bestMat = null, bestScore = Infinity;
  for (let mId = 0; mId < 8; mId++) {
    const fn = masks[mId];
    const m = grid.map((row, r) => row.map((v, c) => (!isFunc[r][c] && fn(r, c) ? !v : v)));
    const fmt = fmtBits(mId);
    for (let i = 0; i < 15; i++) {
      const bit = Boolean((fmt >> (14 - i)) & 1);
      m[c1[i][0]][c1[i][1]] = bit;
      m[c2[i][0]][c2[i][1]] = bit;
    }
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (m[r][c] === m[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (m[r][c] === m[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else run = 1;
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
      }
    }
    if (score < bestScore) { bestScore = score; bestMat = m; }
  }

  const total = size + quiet * 2;
  let rects = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (bestMat[r][c]) rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" rx="0.18"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#1e1b4b">${rects}</g></svg>`;
}

// =============================================================================
// 2. Pure-JS Streaming ZIP Archive Helper (STORE + CRC32)
// =============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32Buf(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(items) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const used = new Set();

  for (const item of items) {
    if (!fs.existsSync(item.path)) continue;
    let name = item.rel_path || item.name;
    if (used.has(name)) {
      const parsed = path.parse(name);
      let n = 1;
      while (used.has(`${parsed.dir ? parsed.dir + "/" : ""}${parsed.name} (${n})${parsed.ext}`)) n++;
      name = `${parsed.dir ? parsed.dir + "/" : ""}${parsed.name} (${n})${parsed.ext}`;
    }
    used.add(name);

    const nameBuf = Buffer.from(name, "utf8");
    const dataBuf = fs.readFileSync(item.path);
    const crc = crc32Buf(dataBuf);
    const size = dataBuf.length;

    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(size, 18);
    lfh.writeUInt32LE(size, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lfh, 30);

    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(0, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(size, 20);
    cdh.writeUInt32LE(size, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    localParts.push(lfh, dataBuf);
    centralParts.push(cdh);
    offset += lfh.length + size;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(centralParts.length, 8);
  eocd.writeUInt16LE(centralParts.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

// =============================================================================
// 3. Network, Mime & Path Helpers
// =============================================================================
const MIME_MAP = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".svg": "image/svg+xml",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg",
  ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown",
  ".zip": "application/zip", ".json": "application/json", ".csv": "text/csv",
};
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg", ".ico"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"]);
const DOC_EXTS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".csv"]);
const ARCHIVE_EXTS = new Set([".zip", ".rar", ".7z", ".tar", ".gz"]);

function detectLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    const low = name.toLowerCase();
    const isVirtual = /virtual|vmware|vbox|docker|wsl|hyper-v|vethernet|loopback|tailscale|zerotier/.test(low);
    for (const info of addrs || []) {
      if (info.family === "IPv4" && !info.internal && !info.address.startsWith("169.254.")) {
        candidates.push({ ip: info.address, score: (isVirtual ? 0 : 10) + (/wi-fi|wlan|en0|eth/.test(low) ? 5 : 0) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? candidates[0].ip : "127.0.0.1";
}

function sanitizeName(name) {
  const base = String(name || "").replace(/\\/g, "/").split("/").pop().trim();
  const clean = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "");
  return (clean || `file_${Date.now()}`).slice(0, 180);
}

function sanitizeRelPath(rel, fallbackName) {
  const parts = String(rel || "").replace(/\\/g, "/").split("/").filter((p) => p && p !== "." && p !== "..");
  if (!parts.length) return { dirs: [], fname: sanitizeName(fallbackName) };
  return {
    dirs: parts.slice(0, -1).map(sanitizeName),
    fname: sanitizeName(parts[parts.length - 1]),
  };
}

function uniquePath(folder, filename) {
  let target = path.join(folder, filename);
  if (!fs.existsSync(target)) return target;
  const parsed = path.parse(filename);
  let counter = 1;
  while (true) {
    target = path.join(folder, `${parsed.name} (${counter++})${parsed.ext}`);
    if (!fs.existsSync(target)) return target;
  }
}

function fileCategory(ext) {
  const e = ext.toLowerCase();
  if (IMAGE_EXTS.has(e)) return "image";
  if (VIDEO_EXTS.has(e)) return "video";
  if (AUDIO_EXTS.has(e)) return "audio";
  if (DOC_EXTS.has(e)) return "doc";
  if (ARCHIVE_EXTS.has(e)) return "archive";
  return "other";
}

function readJsonBody(req, maxBytes = 100000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) { reject(new Error("Payload too large")); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

// =============================================================================
// 4. FluxDrop Server Factory
// =============================================================================
function startFluxDropServer(opts) {
  const {
    startPort = 8787,
    saveDir,
    outboundDir,
    iconPngPath,
    iconIcoPath,
    uiHtmlPath,
    onSaveDirChanged,
    onPickFolder,
    onOpenFolder,
    onRevealFile,
    onPhoneFileArrived,
  } = opts;

  const uiHtml = fs.readFileSync(uiHtmlPath, "utf8");
  const iconPng = fs.existsSync(iconPngPath) ? fs.readFileSync(iconPngPath) : Buffer.alloc(0);
  const iconIco = fs.existsSync(iconIcoPath) ? fs.readFileSync(iconIcoPath) : Buffer.alloc(0);

  const manifestJson = JSON.stringify({
    name: "FluxDrop — by Yajat Bhavsar",
    short_name: "FluxDrop",
    start_url: "/",
    display: "standalone",
    background_color: "#080a12",
    theme_color: "#6366f1",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }],
  });

  const state = {
    saveDir: path.resolve(saveDir),
    outboundDir: path.resolve(outboundDir),
    lanIp: detectLanIp(),
    port: startPort,
    pinEnabled: false,
    pin: String(1000 + crypto.randomInt(9000)),
    version: 1,
    files: new Map(),
    clips: [],
    lastSeen: { phone: 0, laptop: 0 },
    sessionBytes: 0,
    sessionFiles: 0,

    get hostUrl() {
      return `http://${this.lanIp}:${this.port}`;
    },
    get pairUrl() {
      return this.pinEnabled ? `${this.hostUrl}/?pin=${this.pin}` : `${this.hostUrl}/`;
    },
    setSaveDir(newDir) {
      const resolved = path.resolve(newDir);
      fs.mkdirSync(resolved, { recursive: true });
      this.saveDir = resolved;
      this.version += 1;
      if (onSaveDirChanged) onSaveDirChanged(resolved);
      return resolved;
    },
    verifyAccess(isLocal, suppliedPin) {
      if (isLocal || !this.pinEnabled) return true;
      return Boolean(suppliedPin) && suppliedPin.trim() === this.pin;
    },
    addFile(filePath, sender, relPath = "") {
      const stat = fs.statSync(filePath);
      const name = path.basename(filePath);
      const ext = path.extname(name).toLowerCase();
      const id = crypto.randomBytes(6).toString("hex");
      const item = {
        id,
        name,
        rel_path: relPath && relPath !== name ? relPath : "",
        path: filePath,
        size: stat.size,
        sender,
        mime: MIME_MAP[ext] || "application/octet-stream",
        is_image: IMAGE_EXTS.has(ext),
        cat: fileCategory(ext),
        ext: ext.replace(/^\./, "").toUpperCase() || "FILE",
        timestamp: Date.now() / 1000,
      };
      this.files.set(id, item);
      this.sessionBytes += stat.size;
      this.sessionFiles += 1;
      this.version += 1;
      return item;
    },
    getFile(fid) {
      return this.files.get(fid) || null;
    },
    deleteFile(fid) {
      const item = this.files.get(fid);
      if (!item) return false;
      this.files.delete(fid);
      this.version += 1;
      try {
        const res = path.resolve(item.path);
        if ((res.startsWith(this.saveDir + path.sep) || res.startsWith(this.outboundDir + path.sep)) && fs.existsSync(res)) {
          fs.unlinkSync(res);
        }
      } catch (e) {}
      return true;
    },
    snapshot(isLocal) {
      const now = Date.now() / 1000;
      const alive = [];
      for (const [fid, item] of this.files.entries()) {
        if (fs.existsSync(item.path)) {
          alive.push({
            id: item.id, name: item.name, rel_path: item.rel_path, size: item.size,
            sender: item.sender, mime: item.mime, is_image: item.is_image,
            cat: item.cat, ext: item.ext, timestamp: item.timestamp,
          });
        } else {
          this.files.delete(fid);
        }
      }
      alive.sort((a, b) => b.timestamp - a.timestamp);
      const home = os.homedir();
      return {
        version: this.version,
        is_local: isLocal,
        host_url: this.hostUrl,
        pair_url: this.pairUrl,
        pin_enabled: this.pinEnabled,
        pin: isLocal && this.pinEnabled ? this.pin : "",
        save_dir: this.saveDir,
        presets: isLocal ? {
          Downloads: path.join(home, "Downloads", "FluxDrop"),
          Desktop: path.join(home, "Desktop", "FluxDrop"),
          Documents: path.join(home, "Documents", "FluxDrop"),
        } : {},
        phone_online: now - this.lastSeen.phone < 8,
        laptop_online: now - this.lastSeen.laptop < 8,
        session_bytes: this.sessionBytes,
        session_files: this.sessionFiles,
        files: alive,
        clips: this.clips,
      };
    },
  };

  // Load existing files in saveDir on startup
  for (const [sender, dir] of [["phone", state.saveDir], ["laptop", state.outboundDir]]) {
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && !entry.name.startsWith(".")) {
          const full = path.join(dir, entry.name);
          const stat = fs.statSync(full);
          const ext = path.extname(entry.name).toLowerCase();
          const id = crypto.randomBytes(6).toString("hex");
          state.files.set(id, {
            id, name: entry.name, rel_path: "", path: full, size: stat.size,
            sender, mime: MIME_MAP[ext] || "application/octet-stream",
            is_image: IMAGE_EXTS.has(ext), cat: fileCategory(ext),
            ext: ext.replace(/^\./, "").toUpperCase() || "FILE",
            timestamp: stat.mtimeMs / 1000,
          });
        }
      }
    } catch (e) {}
  }

  function sendJson(res, obj, code = 200) {
    const buf = Buffer.from(JSON.stringify(obj), "utf8");
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": buf.length,
      "Cache-Control": "no-store",
    });
    res.end(buf);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const route = parsed.pathname;
      const q = parsed.searchParams;
      const remoteAddr = req.socket.remoteAddress || "";
      const isLocal = ["127.0.0.1", "::1", "::ffff:127.0.0.1", state.lanIp, `::ffff:${state.lanIp}`].includes(remoteAddr);
      const pin = q.get("pin") || req.headers["x-fluxdrop-pin"] || "";

      if (req.method === "GET") {
        if (route === "/" || route === "/index.html") {
          const b = Buffer.from(uiHtml, "utf8");
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": b.length, "Cache-Control": "no-store" });
          res.end(b);
          return;
        }
        if (route === "/manifest.json") {
          const b = Buffer.from(manifestJson, "utf8");
          res.writeHead(200, { "Content-Type": "application/manifest+json", "Content-Length": b.length });
          res.end(b);
          return;
        }
        if (route === "/icon.png") {
          res.writeHead(200, { "Content-Type": "image/png", "Content-Length": iconPng.length });
          res.end(iconPng);
          return;
        }
        if (route === "/favicon.ico") {
          res.writeHead(200, { "Content-Type": "image/x-icon", "Content-Length": iconIco.length });
          res.end(iconIco);
          return;
        }

        if (!state.verifyAccess(isLocal, pin)) { sendJson(res, { error: "Invalid PIN" }, 401); return; }

        if (route === "/api/qr.svg") {
          const svg = Buffer.from(generateQrSvg(state.pairUrl), "utf8");
          res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Content-Length": svg.length, "Cache-Control": "no-store" });
          res.end(svg);
          return;
        }

        if (route === "/api/state") {
          const role = q.get("role") || (isLocal ? "laptop" : "phone");
          if (role === "phone" || role === "laptop") state.lastSeen[role] = Date.now() / 1000;
          sendJson(res, state.snapshot(isLocal));
          return;
        }

        if (route.startsWith("/api/download/")) {
          const fid = decodeURIComponent(route.slice("/api/download/".length));
          const item = state.getFile(fid);
          if (!item || !fs.existsSync(item.path)) { sendJson(res, { error: "Not found" }, 404); return; }
          const stat = fs.statSync(item.path);
          const disp = q.get("inline") === "1" ? "inline" : "attachment";
          const ascii = item.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_") || "download";
          const utf8 = encodeURIComponent(item.name);
          res.writeHead(200, {
            "Content-Type": item.mime,
            "Content-Length": stat.size,
            "Content-Disposition": `${disp}; filename="${ascii}"; filename*=UTF-8''${utf8}`,
            "Cache-Control": "no-store",
          });
          fs.createReadStream(item.path).pipe(res);
          return;
        }

        if (route === "/api/download-all") {
          const from = q.get("from") || "all";
          const targets = Array.from(state.files.values()).filter(
            (f) => (from === "all" || f.sender === from) && fs.existsSync(f.path)
          );
          if (!targets.length) { sendJson(res, { error: "No files" }, 404); return; }
          const zipBuf = buildZipBuffer(targets);
          const stamp = new Date().toISOString().slice(0, 10);
          res.writeHead(200, {
            "Content-Type": "application/zip",
            "Content-Length": zipBuf.length,
            "Content-Disposition": `attachment; filename="FluxDrop_${stamp}.zip"`,
          });
          res.end(zipBuf);
          return;
        }

        sendJson(res, { error: "Not found" }, 404);
        return;
      }

      if (!state.verifyAccess(isLocal, pin)) { sendJson(res, { error: "Invalid PIN" }, 401); return; }

      if (req.method === "POST") {
        if (route === "/api/upload") {
          const rawName = q.get("name") || `file_${Date.now()}`;
          const rel = q.get("rel") || "";
          const sender = q.get("sender") === "laptop" ? "laptop" : "phone";
          const { dirs, fname } = sanitizeRelPath(rel, rawName);
          const baseDir = sender === "phone" ? state.saveDir : state.outboundDir;
          const targetDir = dirs.length ? path.join(baseDir, ...dirs) : baseDir;
          fs.mkdirSync(targetDir, { recursive: true });
          const destPath = uniquePath(targetDir, fname);

          const ws = fs.createWriteStream(destPath);
          req.pipe(ws);
          ws.on("finish", () => {
            const cleanRel = dirs.length ? `${dirs.join("/")}/${path.basename(destPath)}` : "";
            const item = state.addFile(destPath, sender, cleanRel);
            if (sender === "phone" && onPhoneFileArrived) onPhoneFileArrived(item.name);
            sendJson(res, { ok: true, file: { id: item.id, name: item.name, size: item.size } }, 201);
          });
          ws.on("error", (err) => {
            try { fs.unlinkSync(destPath); } catch (e) {}
            sendJson(res, { error: err.message }, 500);
          });
          return;
        }

        if (route === "/api/clip") {
          const body = await readJsonBody(req);
          const text = String(body.text || "").trim().slice(0, 20000);
          const sender = body.sender === "laptop" ? "laptop" : "phone";
          if (!text) { sendJson(res, { error: "Empty" }, 400); return; }
          const clip = { id: crypto.randomBytes(6).toString("hex"), text, sender, timestamp: Date.now() / 1000 };
          state.clips.unshift(clip);
          state.clips = state.clips.slice(0, 50);
          state.version += 1;
          sendJson(res, { ok: true, clip }, 201);
          return;
        }

        if (route === "/api/clear") {
          state.files.clear();
          state.clips = [];
          state.version += 1;
          sendJson(res, { ok: true });
          return;
        }

        if (route === "/api/open-folder") {
          if (!isLocal) { sendJson(res, { error: "Local only" }, 403); return; }
          if (onOpenFolder) await onOpenFolder(state.saveDir);
          sendJson(res, { ok: true });
          return;
        }

        if (route === "/api/pick-folder") {
          if (!isLocal) { sendJson(res, { error: "Local only" }, 403); return; }
          const chosen = onPickFolder ? await onPickFolder() : null;
          sendJson(res, { changed: Boolean(chosen), save_dir: state.saveDir });
          return;
        }

        if (route === "/api/set-folder") {
          if (!isLocal) { sendJson(res, { error: "Local only" }, 403); return; }
          const body = await readJsonBody(req);
          if (!body.path) { sendJson(res, { error: "Missing path" }, 400); return; }
          const resolved = state.setSaveDir(String(body.path));
          sendJson(res, { ok: true, save_dir: resolved });
          return;
        }

        if (route.startsWith("/api/reveal/")) {
          if (!isLocal) { sendJson(res, { error: "Local only" }, 403); return; }
          const fid = decodeURIComponent(route.slice("/api/reveal/".length));
          const item = state.getFile(fid);
          if (item && fs.existsSync(item.path) && onRevealFile) onRevealFile(item.path);
          sendJson(res, { ok: Boolean(item) });
          return;
        }

        if (route === "/api/toggle-pin") {
          if (!isLocal) { sendJson(res, { error: "Local only" }, 403); return; }
          const body = await readJsonBody(req);
          state.pinEnabled = Boolean(body.enabled);
          if (state.pinEnabled) state.pin = String(1000 + crypto.randomInt(9000));
          state.version += 1;
          sendJson(res, { pin_enabled: state.pinEnabled, pin: state.pin });
          return;
        }

        sendJson(res, { error: "Not found" }, 404);
        return;
      }

      if (req.method === "DELETE") {
        if (route.startsWith("/api/file/")) {
          const fid = decodeURIComponent(route.slice("/api/file/".length));
          sendJson(res, { ok: state.deleteFile(fid) });
          return;
        }
        if (route.startsWith("/api/clip/")) {
          const cid = decodeURIComponent(route.slice("/api/clip/".length));
          state.clips = state.clips.filter((c) => c.id !== cid);
          state.version += 1;
          sendJson(res, { ok: true });
          return;
        }
        sendJson(res, { error: "Not found" }, 404);
        return;
      }

      sendJson(res, { error: "Method not allowed" }, 405);
    } catch (err) {
      sendJson(res, { error: err.message || "Server error" }, 500);
    }
  });

  return new Promise((resolve, reject) => {
    let port = startPort;
    function tryListen() {
      server.once("error", (err) => {
        if (err.code === "EADDRINUSE" && port < startPort + 35) {
          port += 1;
          tryListen();
        } else {
          reject(err);
        }
      });
      server.listen(port, "0.0.0.0", () => {
        state.port = port;
        resolve({ server, port, state });
      });
    }
    tryListen();
  });
}

module.exports = { startFluxDropServer };

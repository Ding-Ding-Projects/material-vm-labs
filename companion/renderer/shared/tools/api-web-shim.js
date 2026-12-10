'use strict';
// The small part of Node's Buffer and crypto that the API running machine's engine (api-core.js)
// uses, for the documentation site, where the engine runs in the browser. Synchronous hashes
// (MD5, SHA-1, SHA-256, SHA-384, SHA-512) and HMAC are written out here because the browser's own
// SubtleCrypto is asynchronous. Checked against Node's crypto in tests/api-running-machine-web.test.mjs.
(function (root) {
  const te = new TextEncoder(), td = new TextDecoder();
  class MVLBuffer extends Uint8Array {
    static from(v, enc) {
      if (v instanceof ArrayBuffer) return new MVLBuffer(new Uint8Array(v));
      if (ArrayBuffer.isView(v)) return new MVLBuffer(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      if (Array.isArray(v)) return new MVLBuffer(v);
      const s = String(v);
      if (enc === 'base64' || enc === 'base64url') { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, '').padEnd(Math.ceil(s.length / 4) * 4, '=')); return new MVLBuffer([...b].map((c) => c.charCodeAt(0))); }
      if (enc === 'hex') { const out = new MVLBuffer(s.length >> 1); for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16); return out; }
      if (enc === 'binary' || enc === 'latin1') return new MVLBuffer([...s].map((c) => c.charCodeAt(0) & 255));
      return new MVLBuffer(te.encode(s));
    }
    static concat(list) { const n = list.reduce((a, b) => a + b.length, 0); const out = new MVLBuffer(n); let o = 0; for (const b of list) { out.set(b, o); o += b.length; } return out; }
    static isBuffer(v) { return v instanceof MVLBuffer; }
    static alloc(n) { return new MVLBuffer(n); }
    toString(enc) {
      if (enc === 'hex') return [...this].map((b) => b.toString(16).padStart(2, '0')).join('');
      if (enc === 'base64') { let s = ''; for (let i = 0; i < this.length; i += 0x8000) s += String.fromCharCode.apply(null, this.subarray(i, i + 0x8000)); return btoa(s); }
      if (enc === 'binary' || enc === 'latin1') { let s = ''; for (const b of this) s += String.fromCharCode(b); return s; }
      return td.decode(this);
    }
  }
  const bytes = (v) => (typeof v === 'string' ? te.encode(v) : v instanceof Uint8Array ? v : new Uint8Array(v));

  // ---------- hashes ----------
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));
  function md5(msg) {
    const K = new Int32Array(64).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
    const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const len = msg.length, n = ((len + 8) >> 6) + 1, w = new Int32Array(n * 16);
    for (let i = 0; i < len; i++) w[i >> 2] |= msg[i] << ((i % 4) * 8);
    w[len >> 2] |= 0x80 << ((len % 4) * 8); w[n * 16 - 2] = len * 8; w[n * 16 - 1] = Math.floor(len / 2 ** 29);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let i = 0; i < n * 16; i += 16) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let j = 0; j < 64; j++) {
        let f, g; const r = j >> 4;
        if (r === 0) { f = (b & c) | (~b & d); g = j; } else if (r === 1) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; } else if (r === 2) { f = b ^ c ^ d; g = (3 * j + 5) % 16; } else { f = c ^ (b | ~d); g = (7 * j) % 16; }
        const t = d; d = c; c = b; b = (b + rotl((a + f + K[j] + w[i + g]) | 0, S[r * 4 + (j % 4)])) | 0; a = t;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    const out = new MVLBuffer(16); [a0, b0, c0, d0].forEach((v, i) => { for (let k = 0; k < 4; k++) out[i * 4 + k] = (v >>> (k * 8)) & 255; });
    return out;
  }
  function pad64(msg) { const len = msg.length; const n = Math.ceil((len + 9) / 64) * 64; const b = new Uint8Array(n); b.set(msg); b[len] = 0x80; const bits = len * 8; for (let i = 0; i < 8; i++) b[n - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255; return b; }
  function sha1(msg) {
    const b = pad64(msg); let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]; const w = new Int32Array(80);
    for (let i = 0; i < b.length; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = (b[i + t * 4] << 24) | (b[i + t * 4 + 1] << 16) | (b[i + t * 4 + 2] << 8) | b[i + t * 4 + 3];
      for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
      let [a, bb, c, d, e] = h;
      for (let t = 0; t < 80; t++) { const f = t < 20 ? (bb & c) | (~bb & d) : t < 40 ? bb ^ c ^ d : t < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d; const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6; const tmp = (rotl(a, 5) + f + e + k + w[t]) | 0; e = d; d = c; c = rotl(bb, 30); bb = a; a = tmp; }
      h = [(h[0] + a) | 0, (h[1] + bb) | 0, (h[2] + c) | 0, (h[3] + d) | 0, (h[4] + e) | 0];
    }
    const out = new MVLBuffer(20); h.forEach((v, i) => { out[i * 4] = v >>> 24; out[i * 4 + 1] = (v >>> 16) & 255; out[i * 4 + 2] = (v >>> 8) & 255; out[i * 4 + 3] = v & 255; }); return out;
  }
  const K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(msg) {
    const b = pad64(msg); const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]; const w = new Int32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < b.length; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = (b[i + t * 4] << 24) | (b[i + t * 4 + 1] << 16) | (b[i + t * 4 + 2] << 8) | b[i + t * 4 + 3];
      for (let t = 16; t < 64; t++) { const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3); const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10); w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0; }
      let [a, bb, c, d, e, f, g, hh] = h;
      for (let t = 0; t < 64; t++) { const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25); const ch = (e & f) ^ (~e & g); const t1 = (hh + S1 + ch + K256[t] + w[t]) | 0; const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22); const maj = (a & bb) ^ (a & c) ^ (bb & c); const t2 = (S0 + maj) | 0; hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0; }
      [a, bb, c, d, e, f, g, hh].forEach((v, k) => { h[k] = (h[k] + v) | 0; });
    }
    const out = new MVLBuffer(32); h.forEach((v, i) => { out[i * 4] = v >>> 24; out[i * 4 + 1] = (v >>> 16) & 255; out[i * 4 + 2] = (v >>> 8) & 255; out[i * 4 + 3] = v & 255; }); return out;
  }
  // SHA-512 and SHA-384 with BigInt words (fast enough for signing headers and short bodies).
  const K512 = ['428a2f98d728ae22', '7137449123ef65cd', 'b5c0fbcfec4d3b2f', 'e9b5dba58189dbbc', '3956c25bf348b538', '59f111f1b605d019', '923f82a4af194f9b', 'ab1c5ed5da6d8118', 'd807aa98a3030242', '12835b0145706fbe', '243185be4ee4b28c', '550c7dc3d5ffb4e2', '72be5d74f27b896f', '80deb1fe3b1696b1', '9bdc06a725c71235', 'c19bf174cf692694', 'e49b69c19ef14ad2', 'efbe4786384f25e3', '0fc19dc68b8cd5b5', '240ca1cc77ac9c65', '2de92c6f592b0275', '4a7484aa6ea6e483', '5cb0a9dcbd41fbd4', '76f988da831153b5', '983e5152ee66dfab', 'a831c66d2db43210', 'b00327c898fb213f', 'bf597fc7beef0ee4', 'c6e00bf33da88fc2', 'd5a79147930aa725', '06ca6351e003826f', '142929670a0e6e70', '27b70a8546d22ffc', '2e1b21385c26c926', '4d2c6dfc5ac42aed', '53380d139d95b3df', '650a73548baf63de', '766a0abb3c77b2a8', '81c2c92e47edaee6', '92722c851482353b', 'a2bfe8a14cf10364', 'a81a664bbc423001', 'c24b8b70d0f89791', 'c76c51a30654be30', 'd192e819d6ef5218', 'd69906245565a910', 'f40e35855771202a', '106aa07032bbd1b8', '19a4c116b8d2d0c8', '1e376c085141ab53', '2748774cdf8eeb99', '34b0bcb5e19b48a8', '391c0cb3c5c95a63', '4ed8aa4ae3418acb', '5b9cca4f7763e373', '682e6ff3d6b2b8a3', '748f82ee5defb2fc', '78a5636f43172f60', '84c87814a1f0ab72', '8cc702081a6439ec', '90befffa23631e28', 'a4506cebde82bde9', 'bef9a3f7b2c67915', 'c67178f2e372532b', 'ca273eceea26619c', 'd186b8c721c0c207', 'eada7dd6cde0eb1e', 'f57d4f7fee6ed178', '06f067aa72176fba', '0a637dc5a2c898a6', '113f9804bef90dae', '1b710b35131c471b', '28db77f523047d84', '32caab7b40c72493', '3c9ebe0a15c9bebc', '431d67c49c100d4c', '4cc5d4becb3e42b6', '597f299cfc657e2a', '5fcb6fab3ad6faec', '6c44198c4a475817'].map((x) => BigInt('0x' + x));
  function sha512(msg, is384) {
    const M = (1n << 64n) - 1n; const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & M;
    const len = msg.length; const n = Math.ceil((len + 17) / 128) * 128; const b = new Uint8Array(n); b.set(msg); b[len] = 0x80; const bits = BigInt(len) * 8n; for (let i = 0; i < 16; i++) b[n - 1 - i] = Number((bits >> BigInt(8 * i)) & 255n);
    let h = (is384 ? ['cbbb9d5dc1059ed8', '629a292a367cd507', '9159015a3070dd17', '152fecd8f70e5939', '67332667ffc00b31', '8eb44a8768581511', 'db0c2e0d64f98fa7', '47b5481dbefa4fa4'] : ['6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1', '510e527fade682d1', '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179']).map((x) => BigInt('0x' + x));
    const w = new Array(80);
    for (let i = 0; i < n; i += 128) {
      for (let t = 0; t < 16; t++) { let v = 0n; for (let k = 0; k < 8; k++) v = (v << 8n) | BigInt(b[i + t * 8 + k]); w[t] = v; }
      for (let t = 16; t < 80; t++) { const s0 = rotr(w[t - 15], 1n) ^ rotr(w[t - 15], 8n) ^ (w[t - 15] >> 7n); const s1 = rotr(w[t - 2], 19n) ^ rotr(w[t - 2], 61n) ^ (w[t - 2] >> 6n); w[t] = (w[t - 16] + s0 + w[t - 7] + s1) & M; }
      let [a, bb, c, d, e, f, g, hh] = h;
      for (let t = 0; t < 80; t++) { const S1 = rotr(e, 14n) ^ rotr(e, 18n) ^ rotr(e, 41n); const ch = (e & f) ^ (~e & M & g); const t1 = (hh + S1 + ch + K512[t] + w[t]) & M; const S0 = rotr(a, 28n) ^ rotr(a, 34n) ^ rotr(a, 39n); const maj = (a & bb) ^ (a & c) ^ (bb & c); const t2 = (S0 + maj) & M; hh = g; g = f; f = e; e = (d + t1) & M; d = c; c = bb; bb = a; a = (t1 + t2) & M; }
      h = [a, bb, c, d, e, f, g, hh].map((v, k) => (h[k] + v) & M);
    }
    const out = new MVLBuffer(is384 ? 48 : 64); h.slice(0, is384 ? 6 : 8).forEach((v, i) => { for (let k = 0; k < 8; k++) out[i * 8 + k] = Number((v >> BigInt(56 - 8 * k)) & 255n); }); return out;
  }
  const ALGS = { md5: [md5, 64], sha1: [sha1, 64], sha256: [sha256, 64], sha384: [(m) => sha512(m, true), 128], sha512: [(m) => sha512(m, false), 128] };
  const algOf = (a) => { const x = ALGS[String(a).toLowerCase().replace('-', '')]; if (!x) throw new Error('The ' + a + ' hash is not available in the browser.'); return x; };
  const finish = (out, enc) => (enc ? out.toString(enc) : out);
  function createHash(alg) { const [fn] = algOf(alg); const parts = []; return { update(d) { parts.push(bytes(d)); return this; }, digest(enc) { return finish(fn(MVLBuffer.concat(parts)), enc); } }; }
  function createHmac(alg, key) {
    const [fn, block] = algOf(alg); let k = bytes(key); if (k.length > block) k = fn(k); const kk = new Uint8Array(block); kk.set(k);
    const ipad = kk.map((x) => x ^ 0x36), opad = kk.map((x) => x ^ 0x5c); const parts = [];
    return { update(d) { parts.push(bytes(d)); return this; }, digest(enc) { const inner = fn(MVLBuffer.concat([ipad, ...parts])); return finish(fn(MVLBuffer.concat([opad, inner])), enc); } };
  }
  const randomBytes = (n) => { const b = new MVLBuffer(n); crypto.getRandomValues(b); return b; };
  root.MVLBuffer = MVLBuffer;
  root.MVLWebCrypto = { createHash, createHmac, randomBytes, randomUUID: () => crypto.randomUUID() };
})(typeof self !== 'undefined' ? self : this);

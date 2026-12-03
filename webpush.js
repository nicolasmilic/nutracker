/*
 * Web Push sin dependencias (RFC 8291 aes128gcm + VAPID RFC 8292) con el crypto de Node.
 * Las claves VAPID se generan una vez y viven en el estado del servidor (o en
 * VAPID_PUBLIC / VAPID_PRIVATE si se definen en el entorno).
 */
"use strict";
const crypto = require("crypto");
const https = require("https");

const b64u = buf => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

function newKeys() {
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" });
  return { pub: b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)])), priv: jwk.d };
}

function privKey(keys) {
  const raw = unb64u(keys.pub);
  return crypto.createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: keys.priv, x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33, 65)) } });
}

function vapidJwt(keys, aud, subject) {
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key: privKey(keys), dsaEncoding: "ieee-p1363" });
  return head + "." + body + "." + b64u(sig);
}

function encrypt(sub, payload) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const ecdh = crypto.createECDH("prime256v1");
  const asPub = ecdh.generateKeys();
  const shared = ecdh.computeSecret(uaPub);
  const salt = crypto.randomBytes(16);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const enc = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, enc]);
}

/* envía un aviso; resuelve con el código HTTP (404/410 = suscripción vencida) */
function send(keys, sub, data, subject) {
  return new Promise((resolve, reject) => {
    const u = new URL(sub.endpoint);
    const body = encrypt(sub, JSON.stringify(data));
    const r = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method: "POST",
      headers: {
        Authorization: "vapid t=" + vapidJwt(keys, u.origin, subject) + ", k=" + keys.pub,
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        "Content-Length": body.length, TTL: "14400", Urgency: "normal"
      }
    }, resp => { resp.resume(); resp.on("end", () => resolve(resp.statusCode)); });
    r.on("error", reject);
    r.setTimeout(15000, () => r.destroy(new Error("push timeout")));
    r.end(body);
  });
}

module.exports = { newKeys, send };

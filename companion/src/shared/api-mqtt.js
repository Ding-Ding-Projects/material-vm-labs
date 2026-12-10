'use strict';
// API running machine: an MQTT 3.1.1 client (mqtt:// over TCP, mqtts:// over TLS). Connect with a
// client id and optional user name and password, subscribe, publish at QoS 0 or 1 with retain, and
// see every packet on a timeline. QoS 2 and MQTT 5 properties are not built: they say so.
const net = require('node:net');
const tls = require('node:tls');

const T = { CONNECT: 1, CONNACK: 2, PUBLISH: 3, PUBACK: 4, SUBSCRIBE: 8, SUBACK: 9, UNSUBSCRIBE: 10, UNSUBACK: 11, PINGREQ: 12, PINGRESP: 13, DISCONNECT: 14 };
const CONNACK_REASON = ['accepted', 'unacceptable protocol version', 'client id rejected', 'server unavailable', 'bad user name or password', 'not authorised'];

const str = (s) => { const b = Buffer.from(String(s), 'utf8'); if (b.length > 65535) throw new Error('A string in an MQTT packet is longer than 65535 bytes.'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
function remaining(n) { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return Buffer.from(out); }
const packet = (type, flags, body) => Buffer.concat([Buffer.from([(type << 4) | flags]), remaining(body.length), body]);
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
function validTopic(t, filter) {
  if (typeof t !== 'string' || !t || Buffer.byteLength(t) > 65535 || t.includes('\u0000')) return false;
  if (!filter) return !/[#+]/.test(t);
  return t.split('/').every((lv, i, a) => (lv.includes('#') ? lv === '#' && i === a.length - 1 : !lv.includes('+') || lv === '+'));
}

function connectPacket({ clientId, username, password, keepalive = 60, clean = true, will }) {
  let flags = clean ? 2 : 0;
  const payload = [str(clientId)];
  if (will) { flags |= 4 | ((will.qos || 0) << 3) | (will.retain ? 32 : 0); payload.push(str(will.topic), u16(Buffer.byteLength(will.payload || '')), Buffer.from(will.payload || '')); }
  if (username) { flags |= 128; payload.push(str(username)); }
  if (password) { flags |= 64; payload.push(u16(Buffer.byteLength(password)), Buffer.from(password)); }
  return packet(T.CONNECT, 0, Buffer.concat([str('MQTT'), Buffer.from([4, flags]), u16(keepalive), ...payload]));
}
function publishPacket(topic, payload, qos, retain, id) {
  const parts = [str(topic)]; if (qos > 0) parts.push(u16(id)); parts.push(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload)));
  return packet(T.PUBLISH, (qos << 1) | (retain ? 1 : 0), Buffer.concat(parts));
}
// Splits a byte stream into packets.
function reader(onPacket) {
  let buf = Buffer.alloc(0);
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      let mult = 1, len = 0, i = 1, b;
      do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mult; mult *= 128; if (mult > 128 ** 4) throw new Error('A malformed MQTT length.'); } while (b & 128);
      if (buf.length < i + len) return;
      onPacket(buf[0] >> 4, buf[0] & 15, buf.subarray(i, i + len));
      buf = buf.subarray(i + len);
    }
  };
}

// opts: { url, clientId, username, password, keepalive, verifyTls, onEvent }
function openMqtt(opts) {
  const u = new URL(opts.url);
  if (!/^mqtts?:$/.test(u.protocol)) throw new Error('An MQTT address starts with mqtt:// or mqtts://.');
  const port = Number(u.port) || (u.protocol === 'mqtts:' ? 8883 : 1883);
  const clientId = opts.clientId || 'mvl-' + Math.random().toString(36).slice(2, 10);
  const t0 = Date.now(); const ev = (e) => { try { opts.onEvent(Object.assign({ at: Date.now() - t0 }, e)); } catch { /* the page went away */ } };
  const sock = u.protocol === 'mqtts:' ? tls.connect({ host: u.hostname, port, servername: u.hostname, rejectUnauthorized: opts.verifyTls !== false }) : net.connect({ host: u.hostname, port });
  let nextId = 0, ping = null, open = false;
  const newId = () => { nextId = (nextId % 65535) + 1; return nextId; };
  const pending = new Map();
  const write = (b) => { if (!sock.destroyed) sock.write(b); };
  sock.setTimeout(30000, () => { ev({ type: 'error', message: 'The broker did not answer within 30 seconds.' }); sock.destroy(); });
  sock.on(u.protocol === 'mqtts:' ? 'secureConnect' : 'connect', () => {
    write(connectPacket({ clientId, username: opts.username || decodeURIComponent(u.username || ''), password: opts.password || decodeURIComponent(u.password || ''), keepalive: opts.keepalive || 60 }));
    ev({ type: 'connecting', clientId });
  });
  sock.on('data', reader((type, flags, body) => {
    if (type === T.CONNACK) {
      const code = body[1];
      if (code !== 0) { ev({ type: 'error', message: 'The broker refused the connection: ' + (CONNACK_REASON[code] || 'code ' + code) + '.' }); sock.destroy(); return; }
      open = true; sock.setTimeout(0); ev({ type: 'open', sessionPresent: !!(body[0] & 1) });
      ping = setInterval(() => write(packet(T.PINGREQ, 0, Buffer.alloc(0))), (opts.keepalive || 60) * 750);
    } else if (type === T.PUBLISH) {
      const qos = (flags >> 1) & 3; const tl = body.readUInt16BE(0); const topic = body.subarray(2, 2 + tl).toString('utf8');
      let off = 2 + tl; let id = null; if (qos > 0) { id = body.readUInt16BE(off); off += 2; }
      const payload = body.subarray(off);
      if (qos === 1) write(packet(T.PUBACK, 0, u16(id)));
      if (qos === 2) ev({ type: 'warn', message: 'A QoS 2 message arrived; QoS 2 is not built, so it was not acknowledged.' });
      const text = payload.toString('utf8');
      ev({ type: 'message', dir: 'in', topic, qos, retain: !!(flags & 1), data: Buffer.from(text, 'utf8').equals(payload) ? text : payload.toString('base64'), binary: !Buffer.from(text, 'utf8').equals(payload) });
    } else if (type === T.PUBACK || type === T.SUBACK || type === T.UNSUBACK) {
      const id = body.readUInt16BE(0); const p = pending.get(id); pending.delete(id);
      if (type === T.SUBACK) { const granted = [...body.subarray(2)]; ev({ type: 'subscribed', topics: p && p.topics, granted: granted.map((g) => (g === 128 ? 'refused' : 'QoS ' + g)) }); }
      else ev({ type: type === T.PUBACK ? 'acknowledged' : 'unsubscribed', id, topics: p && p.topics });
    } else if (type === T.PINGRESP) { /* keepalive answered */ }
  }));
  sock.on('error', (e) => ev({ type: 'error', message: e.message }));
  sock.on('close', () => { clearInterval(ping); open = false; ev({ type: 'close' }); });
  const need = () => { if (!open) throw new Error('The MQTT connection is not open.'); };
  return {
    publish(topic, payload, { qos = 0, retain = false } = {}) {
      need(); if (!validTopic(topic, false)) throw new Error('A topic to publish to has no + or # and is not empty.');
      if (qos === 2) throw new Error('QoS 2 is not built yet; use QoS 0 or 1.');
      const id = qos ? newId() : 0; if (qos) pending.set(id, { topics: [topic] });
      write(publishPacket(topic, payload, qos, retain, id)); ev({ type: 'message', dir: 'out', topic, qos, retain, data: String(payload) });
    },
    subscribe(topics, qos = 0) {
      need(); topics = [].concat(topics); if (!topics.length || !topics.every((t) => validTopic(t, true))) throw new Error('A topic filter uses + for one level and # only at the end.');
      if (qos === 2) throw new Error('QoS 2 is not built yet; use QoS 0 or 1.');
      const id = newId(); pending.set(id, { topics });
      write(packet(T.SUBSCRIBE, 2, Buffer.concat([u16(id), ...topics.map((t) => Buffer.concat([str(t), Buffer.from([qos])]))])));
    },
    unsubscribe(topics) { need(); topics = [].concat(topics); const id = newId(); pending.set(id, { topics }); write(packet(T.UNSUBSCRIBE, 2, Buffer.concat([u16(id), ...topics.map(str)]))); },
    close() { try { if (open) write(packet(T.DISCONNECT, 0, Buffer.alloc(0))); } catch { /* closing anyway */ } sock.end(); clearInterval(ping); },
    send(data) { const m = /^(\S+)\s([\s\S]*)$/.exec(String(data)); if (!m) throw new Error('Write the topic, a space, then the message.'); this.publish(m[1], m[2]); }
  };
}

module.exports = { openMqtt, _internal: { connectPacket, publishPacket, reader, remaining, validTopic, T } };

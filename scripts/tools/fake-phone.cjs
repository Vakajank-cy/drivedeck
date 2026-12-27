// A minimal stand-in for a phone running Android Auto's "head unit server".
// Usage: node scripts/tools/fake-phone.cjs [port]   (needs the openssl command)
const net = require('node:net')
const tls = require('node:tls')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Duplex } = require('node:stream')
const { execFileSync } = require('node:child_process')

function makeCert() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-phone-'))
  const key = path.join(dir, 'k.pem')
  const cert = path.join(dir, 'c.pem')
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=fake-phone', '-days', '2'].concat(
      ['-keyout', key, '-out', cert]
    ),
    { stdio: 'ignore' }
  )
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) }
}

const frame = (ch, flags, body) => {
  const h = Buffer.from([ch, flags, 0, 0])
  h.writeUInt16BE(body.length, 2)
  return Buffer.concat([h, body])
}
const msg = (id, payload = Buffer.alloc(0)) => {
  const b = Buffer.alloc(2)
  b.writeUInt16BE(id)
  return Buffer.concat([b, payload])
}

/** onEvent(name, data): 'version' | 'secure' | 'auth' | 'services' | 'closed' */
function startFakePhone(port, onEvent = () => {}, { hangUps = 0, project = false } = {}) {
  const creds = makeCert()
  let left = hangUps // sessions the phone ends right after learning about the car
  const server = net.createServer((sock) => {
    let channel = 0
    let buf = Buffer.alloc(0)
    let secure = false
    let answered = false
    const parts = []
    const wire = new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        sock.write(secure ? frame(channel, 0x0b, chunk) : frame(0, 0x03, msg(3, chunk)))
        cb()
      }
    })
    const t = new tls.TLSSocket(wire, { isServer: true, ...creds, maxVersion: 'TLSv1.2' })
    t.on('secure', () => onEvent('secure'))
    t.on('error', (e) => onEvent('tls-error', e.message))
    t.on('data', (d) => {
      parts.push(d)
      const all = Buffer.concat(parts)
      if (!answered && all.readUInt16BE(0) === 6) {
        answered = true
        setTimeout(() => onEvent('services', Buffer.concat(parts).subarray(2)), 100)
        if (left-- > 0) setTimeout(() => sock.end(), 400)
        else if (project)
          setTimeout(() => {
            channel = 3 // main screen: open the channel, then ask for H.264
            t.write(msg(7, Buffer.from([0x08, 0x00, 0x10, 0x03])), () =>
              t.write(msg(0x8000, Buffer.from([0x08, 0x03])))
            )
          }, 400)
      }
    })
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      while (buf.length >= 4) {
        const flags = buf[1]
        const head = (flags & 3) === 1 ? 8 : 4
        const len = buf.readUInt16BE(2)
        if (buf.length < head + len) return
        const body = buf.subarray(head, head + len)
        buf = buf.subarray(head + len)
        if (flags & 0x08) {
          wire.push(Buffer.from(body))
          continue
        }
        const id = body.readUInt16BE(0)
        if (id === 1) {
          onEvent('version')
          sock.write(frame(0, 0x03, msg(2, Buffer.from([0, 1, 0, 7, 0, 0]))))
        } else if (id === 3) wire.push(Buffer.from(body.subarray(2)))
        else if (id === 4) {
          onEvent('auth')
          secure = true
          t.write(msg(5)) // SERVICE_DISCOVERY_REQUEST
        } else if (id === 0x0b) sock.write(frame(0, 0x03, msg(0x0c, Buffer.from(body.subarray(2)))))
      }
    })
    sock.on('error', () => {})
    sock.on('close', () => onEvent('closed'))
    server.phoneSocket = sock
  })
  server.listen(port, '127.0.0.1')
  return server
}

module.exports = { startFakePhone }
if (require.main === module) {
  const port = Number(process.argv[2]) || 5277
  startFakePhone(port, (n, d) => console.log(new Date().toISOString(), n, d ? String(d.length ?? d) : ''))
  console.log('fake phone on', port)
}

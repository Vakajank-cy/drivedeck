import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as net from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import { PhoneNetLink, USB_HOST } from '../PhoneNetLink'
import { AAStack } from '../stack/index'
import { UsbAdbLink } from '../UsbAdbLink'

vi.hoisted(() => {
  Object.assign(process, { resourcesPath: `${process.cwd()}/src/main/services/projection/driver` })
})

const require = createRequire(import.meta.url)
const { startFakePhone } = require('../../../../../../../scripts/tools/fake-phone.cjs') as {
  startFakePhone(port: number, onEvent: (name: string, data?: Buffer) => void): net.Server
}

const C = { CNXN: 0x4e584e43, AUTH: 0x48545541, OPEN: 0x4e45504f, OKAY: 0x59414b4f }
const CLSE = 0x45534c43
const WRTE = 0x45545257

/** The phone end of USB debugging: approval, then a tunnel to the fake phone's server. */
class FakeUsbPhone {
  opened = false
  serialNumber = 'fake'
  productName = 'Fake phone'
  approvals = 0
  known = false
  private inbox: Buffer[] = []
  private waiting: (() => void) | null = null
  private header: Buffer | null = null
  private body = Buffer.alloc(0)
  private streams = new Map<number, net.Socket>()
  private alt = {
    alternateSetting: 0,
    interfaceClass: 0xff,
    interfaceSubclass: 0x42,
    interfaceProtocol: 1,
    endpoints: [
      { endpointNumber: 1, direction: 'in', type: 'bulk', packetSize: 512 },
      { endpointNumber: 2, direction: 'out', type: 'bulk', packetSize: 512 }
    ]
  }
  configurations = [
    {
      configurationValue: 1,
      interfaces: [{ interfaceNumber: 3, alternates: [this.alt], alternate: this.alt }]
    }
  ]
  configuration = this.configurations[0]

  constructor(
    private readonly port: number,
    private readonly allow = true
  ) {}

  async open() {
    this.opened = true
  }
  async close() {
    this.opened = false
  }
  async claimInterface() {}
  async releaseInterface() {}
  async selectConfiguration() {}

  private send(command: number, a0: number, a1: number, data = Buffer.alloc(0)) {
    const h = Buffer.alloc(24)
    h.writeUInt32LE(command, 0)
    h.writeUInt32LE(a0, 4)
    h.writeUInt32LE(a1, 8)
    h.writeUInt32LE(data.length, 12)
    h.writeInt32LE(~command, 20)
    this.inbox.push(h)
    if (data.length) this.inbox.push(data)
    this.waiting?.()
  }

  async transferIn(_ep: number, length: number, timeout = 1000) {
    if (!this.inbox.length)
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('transfer timed out')), Math.min(timeout, 150))
        this.waiting = () => {
          clearTimeout(t)
          resolve()
        }
      })
    const b = Buffer.from(this.inbox.shift()!)
    expect(b.length).toBeLessThanOrEqual(length)
    return { status: 'ok', data: new DataView(b.buffer, b.byteOffset, b.byteLength) }
  }

  async transferOut(_ep: number, data: Uint8Array) {
    if (data.length === 0) return
    if (!this.header) this.header = Buffer.from(data)
    else this.body = Buffer.concat([this.body, data])
    if (this.body.length < this.header.readUInt32LE(12)) return
    const [h, body] = [this.header, this.body]
    this.header = null
    this.body = Buffer.alloc(0)
    this.handle(h.readUInt32LE(0), h.readUInt32LE(4), h.readUInt32LE(8), body)
  }

  private handle(command: number, a0: number, a1: number, body: Buffer) {
    const online = () =>
      this.send(C.CNXN, 0x01000001, 0x40000, Buffer.from('device::ro.product.name=x;features=cmd'))
    if (command === C.CNXN) this.send(C.AUTH, 1, 0, Buffer.alloc(20, 7))
    else if (command === C.AUTH && a0 === 2) {
      if (this.known) online()
      else this.send(C.AUTH, 1, 0, Buffer.alloc(20, 8))
    } else if (command === C.AUTH && a0 === 3) {
      this.approvals++
      if (!this.allow) return
      this.known = true
      setTimeout(online, 50)
    } else if (command === C.OPEN) {
      expect(body.toString()).toContain('tcp:5277')
      const s = net.createConnection({ host: '127.0.0.1', port: this.port })
      const id = a0 + 100
      s.once('connect', () => {
        this.streams.set(id, s)
        this.send(C.OKAY, id, a0)
      })
      s.on('data', (d: Buffer) => this.send(WRTE, id, a0, d))
      s.on('error', () => this.send(CLSE, 0, a0))
      s.on('close', () => this.streams.delete(id) && this.send(CLSE, id, a0))
    } else if (command === WRTE) {
      this.streams.get(a1)?.write(body)
      this.send(C.OKAY, a1, a0)
    } else if (command === CLSE) this.streams.get(a1)?.destroy()
  }
}

const keyFile = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'dd-')), 'key')
const source = (...d: unknown[]) => ({ getDevices: async () => d as USBDevice[] })

describe('UsbAdbLink', () => {
  test('starts Android Auto through the cable, and asks for approval only once', async () => {
    let services: Buffer | undefined
    const server = startFakePhone(5393, (n, d) => {
      if (n === 'services') services = d
    })
    const phone = new FakeUsbPhone(5393)
    const file = keyFile()
    const usb = new UsbAdbLink(source({ configurations: [] }, phone), file)
    const link = new PhoneNetLink(5277, (ok) => usb.dial(ok))
    const reasons: unknown[] = []
    link.on('change', () => reasons.push(link.snapshot().reason))
    const ready = new Promise((r) => link.once('ready', r))
    link.setTarget(USB_HOST)
    await ready
    expect(reasons).toContain('usbAuth')

    const aa = new AAStack({
      huName: 'DriveDeck',
      videoWidth: 1280,
      videoHeight: 720,
      videoFps: 30,
      videoDpi: 140,
      displayWidth: 1280,
      displayHeight: 720
    } as never)
    aa.on('error', () => {})
    aa.attachSocket(link.take()!)
    await vi.waitFor(() => expect(services).toBeDefined(), { timeout: 10_000 })
    expect(services!.toString('latin1')).toContain('DriveDeck')
    link.setTarget('')
    aa.stop()
    await usb.close()
    expect(phone.opened).toBe(false)

    const again = new UsbAdbLink(source(phone), file)
    const socket = await again.dial(() => {})
    expect(phone.approvals).toBe(1)
    socket.destroy()
    await again.close()
    server.close()
  }, 30_000)

  test('tells the possible problems apart', async () => {
    const none = new UsbAdbLink(source({ configurations: [] }), keyFile())
    await expect(none.dial(() => {})).rejects.toMatchObject({ code: 'ENODEV' })

    const busy = new FakeUsbPhone(1)
    busy.claimInterface = async () => {
      throw new Error('Access denied')
    }
    const held = new UsbAdbLink(source(busy), keyFile())
    await expect(held.dial(() => {})).rejects.toMatchObject({ code: 'EBUSY' })

    const off = new UsbAdbLink(source(new FakeUsbPhone(5394)), keyFile())
    await expect(off.dial(() => {})).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    await off.close()
  }, 20_000)
})

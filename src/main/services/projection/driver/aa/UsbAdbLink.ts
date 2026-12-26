/**
 * UsbAdbLink — reaches the phone's head unit server through its USB cable, using the phone's own
 * "USB debugging" interface. Windows ships a driver for that interface, so nothing is installed.
 *
 * DriveDeck addition, not part of upstream LIVI.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import * as net from 'node:net'
import * as path from 'node:path'
import {
  type AdbCredentialStore,
  type AdbDaemonConnection,
  AdbDaemonTransport,
  type AdbPacketData,
  AdbPacketHeader,
  type AdbPacketInit,
  type AdbSocket
} from '@yume-chan/adb'
import { type Consumable, ReadableStream, WritableStream } from '@yume-chan/stream-extra'

const HEADER_BYTES = 24
const READ_MS = 1_000
const WRITE_MS = 5_000
const APPROVAL_MS = 60_000

export type UsbSource = { getDevices(): Promise<USBDevice[]> }
type TimedDevice = USBDevice & {
  transferIn(ep: number, length: number, timeout?: number): Promise<USBInTransferResult>
  transferOut(
    ep: number,
    data: Uint8Array<ArrayBuffer>,
    timeout?: number
  ): Promise<USBOutTransferResult>
}
type AdbInterface = {
  configuration: number
  number: number
  alternate: number
  inEp: number
  outEp: number
}

const fail = (code: string, message: string): Error => Object.assign(new Error(message), { code })

export function adbInterfaceOf(device: USBDevice): AdbInterface | null {
  for (const c of device.configurations ?? []) {
    for (const i of c.interfaces) {
      for (const a of i.alternates) {
        if (a.interfaceClass !== 0xff || a.interfaceSubclass !== 0x42 || a.interfaceProtocol !== 1)
          continue
        const inEp = a.endpoints.find((e) => e.direction === 'in' && e.type === 'bulk')
        const outEp = a.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk')
        if (inEp && outEp)
          return {
            configuration: c.configurationValue,
            number: i.interfaceNumber,
            alternate: a.alternateSetting,
            inEp: inEp.endpointNumber,
            outEp: outEp.endpointNumber
          }
      }
    }
  }
  return null
}

/** ADB packets over one claimed USB interface. */
class UsbConnection implements AdbDaemonConnection {
  readonly readable: ReadableStream<AdbPacketData>
  readonly writable: WritableStream<Consumable<AdbPacketInit>>
  private closed = false

  constructor(
    private readonly device: TimedDevice,
    private readonly iface: AdbInterface,
    packetSize: number
  ) {
    this.readable = new ReadableStream<AdbPacketData>(
      {
        pull: async (controller) => {
          const packet = await this.readPacket()
          if (packet) controller.enqueue(packet)
          else controller.close()
        },
        cancel: () => this.close()
      },
      { highWaterMark: 0 }
    )
    this.writable = new WritableStream<Consumable<AdbPacketInit>>({
      write: (chunk) =>
        chunk.tryConsume(async (init) => {
          const header = new Uint8Array(HEADER_BYTES)
          AdbPacketHeader.serialize({ ...init, payloadLength: init.payload.length }, header)
          await this.device.transferOut(iface.outEp, header, WRITE_MS)
          if (init.payload.length === 0) return
          await this.device.transferOut(iface.outEp, new Uint8Array(init.payload), WRITE_MS)
          // A full last packet does not end the transfer by itself
          if (init.payload.length % packetSize === 0)
            await this.device.transferOut(iface.outEp, new Uint8Array(0), WRITE_MS)
        }),
      close: () => this.close(),
      abort: () => this.close()
    })
  }

  private async read(length: number): Promise<Uint8Array | null> {
    let quickFailures = 0
    while (!this.closed) {
      const started = Date.now()
      try {
        const r = await this.device.transferIn(this.iface.inEp, length, READ_MS)
        if (r.data?.byteLength)
          return new Uint8Array(r.data.buffer as ArrayBuffer, r.data.byteOffset, r.data.byteLength)
        if (r.status === 'stall') await this.device.clearHalt('in', this.iface.inEp)
      } catch (e) {
        const message = (e as Error).message ?? ''
        // An idle phone sends nothing, so a read that times out is simply repeated. The wording of
        // that error differs per system, hence only a lost phone or a burst of errors ends the loop.
        const gone = /disconnect|no[\s_-]?device|not[\s_-]?found|gone/i.test(message)
        quickFailures = Date.now() - started < 100 ? quickFailures + 1 : 0
        if (gone || quickFailures > 20) {
          if (!this.closed) console.log(`[UsbAdbLink] read ended: ${message}`)
          return null
        }
        if (quickFailures) await new Promise((r) => setTimeout(r, 25))
      }
    }
    return null
  }

  private async readPacket(): Promise<AdbPacketData | null> {
    while (true) {
      const head = await this.read(HEADER_BYTES)
      if (!head) return null
      if (head.length !== HEADER_BYTES) continue
      const v = new DataView(head.buffer, head.byteOffset, HEADER_BYTES)
      const command = v.getUint32(0, true)
      if (v.getInt32(20, true) !== ~command) continue
      const length = v.getUint32(12, true)
      const payload = new Uint8Array(length)
      for (let at = 0; at < length; ) {
        const part = await this.read(length - at)
        if (!part) return null
        payload.set(part.subarray(0, length - at), at)
        at += part.length
      }
      return {
        command,
        arg0: v.getUint32(4, true),
        arg1: v.getUint32(8, true),
        checksum: v.getUint32(16, true),
        magic: v.getInt32(20, true),
        payload
      } as AdbPacketData
    }
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    try {
      await this.device.releaseInterface(this.iface.number)
    } catch {
      // unplugged
    }
    try {
      await this.device.close()
    } catch {
      // unplugged
    }
  }
}

/** One key per computer. The phone remembers it once the user ticks "always allow". */
function keyStore(file: string, onApproval: () => void): AdbCredentialStore {
  return {
    async generateKey() {
      const pair = await globalThis.crypto.subtle.generateKey(
        {
          name: 'RSASSA-PKCS1-v1_5',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-1'
        },
        true,
        ['sign', 'verify']
      )
      const buffer = new Uint8Array(
        await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey)
      )
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, buffer, { mode: 0o600 })
      onApproval()
      return { buffer, name: 'DriveDeck' }
    },
    *iterateKeys() {
      if (existsSync(file)) yield { buffer: new Uint8Array(readFileSync(file)), name: 'DriveDeck' }
    }
  }
}

export class UsbAdbLink {
  private transport: AdbDaemonTransport | null = null

  constructor(
    private readonly usb: UsbSource,
    private readonly keyFile: string,
    private readonly port = 5277
  ) {}

  /**
   * Opens a socket to the phone's server. Error codes: ENODEV no phone with USB debugging,
   * EBUSY another program or driver holds it, EACCES not allowed on the phone, ECONNREFUSED
   * the server is off.
   */
  async dial(onApproval: () => void): Promise<net.Socket> {
    const transport = this.transport ?? (await this.open(onApproval))
    let remote: AdbSocket
    try {
      remote = await transport.connect(`tcp:${this.port}`)
    } catch (e) {
      console.log(`[UsbAdbLink] server not reachable: ${(e as Error).message}`)
      throw fail('ECONNREFUSED', 'head unit server is off')
    }
    return this.toNetSocket(remote)
  }

  async close(): Promise<void> {
    const t = this.transport
    this.transport = null
    await t?.close()
  }

  private async open(onApproval: () => void): Promise<AdbDaemonTransport> {
    const devices = await this.usb.getDevices()
    const found = devices.map((d) => ({ d, i: adbInterfaceOf(d) })).find((x) => x.i)
    if (!found?.i) {
      console.log(`[UsbAdbLink] no USB debugging interface among ${devices.length} devices`)
      throw fail('ENODEV', 'no phone with USB debugging')
    }
    const { d: device, i: iface } = found
    console.log(`[UsbAdbLink] phone: ${device.manufacturerName ?? ''} ${device.productName ?? ''}`)
    try {
      if (!device.opened) await device.open()
      if (device.configuration?.configurationValue !== iface.configuration)
        await device.selectConfiguration(iface.configuration)
      await device.claimInterface(iface.number)
    } catch (e) {
      console.log(`[UsbAdbLink] cannot open phone: ${(e as Error).message}`)
      await device.close().catch(() => {})
      throw fail('EBUSY', 'phone USB interface is in use')
    }

    const out = device.configuration?.interfaces
      .find((i) => i.interfaceNumber === iface.number)
      ?.alternate.endpoints.find((e) => e.direction === 'out')
    const connection = new UsbConnection(device as TimedDevice, iface, out?.packetSize ?? 512)
    // An existing key may also need approval again, so say so if the phone keeps us waiting
    const hint = setTimeout(onApproval, 2_000)
    let timer: NodeJS.Timeout | undefined
    try {
      const transport = await Promise.race([
        AdbDaemonTransport.authenticate({
          serial: device.serialNumber ?? 'phone',
          connection,
          credentialStore: keyStore(this.keyFile, onApproval)
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('no answer on the phone')), APPROVAL_MS)
        })
      ])
      console.log('[UsbAdbLink] phone allowed USB debugging')
      this.transport = transport
      const forget = (): void => {
        if (this.transport === transport) this.transport = null
        void connection.close()
      }
      transport.disconnected.then(forget, forget)
      return transport
    } catch (e) {
      console.log(`[UsbAdbLink] not allowed: ${(e as Error).message}`)
      await connection.close()
      throw fail('EACCES', 'USB debugging was not allowed')
    } finally {
      clearTimeout(hint)
      clearTimeout(timer)
    }
  }

  /** The Android Auto session wants a real socket, so join the two through loopback. */
  private toNetSocket(remote: AdbSocket): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
      let mine: net.Socket
      const server = net.createServer({ allowHalfOpen: false }, (local) => {
        // Only our own connection may use the tunnel
        if (local.remotePort !== mine.localPort) {
          local.destroy()
          return
        }
        server.close()
        local.setNoDelay(true)
        const writer = remote.writable.getWriter()
        const end = (): void => {
          local.destroy()
          void Promise.resolve(remote.close()).catch(() => {})
        }
        local.on('data', (chunk: Buffer) => {
          local.pause()
          writer.write(new Uint8Array(chunk)).then(() => local.resume(), end)
        })
        local.on('error', end)
        local.on('close', end)
        void (async () => {
          const reader = remote.readable.getReader()
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            if (!local.write(value)) await new Promise((r) => local.once('drain', r))
          }
        })().then(end, end)
      })
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as net.AddressInfo
        mine = net.createConnection({ host: '127.0.0.1', port, allowHalfOpen: true })
        mine.once('error', reject)
        mine.once('connect', () => {
          mine.off('error', reject)
          resolve(mine)
        })
      })
    })
  }
}

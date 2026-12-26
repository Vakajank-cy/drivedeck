/**
 * PhoneNetLink — reaches a phone's own Android Auto "head unit server" (TCP 5277) over the
 * local network. No USB driver, dongle or Bluetooth is needed, so it works on every platform.
 *
 * DriveDeck addition, not part of upstream LIVI.
 */

import { EventEmitter } from 'node:events'
import * as net from 'node:net'
import * as os from 'node:os'

export const PHONE_SERVER_PORT = 5277

const DIAL_TIMEOUT_MS = 4_000
const REDIAL_MS = 3_000
const SCAN_TIMEOUT_MS = 900
const SCAN_CONCURRENCY = 64

export type PhoneLinkState = 'off' | 'searching' | 'connected'
// refused = phone answers but its server is off; unreachable = wrong address, asleep or other network
export type PhoneLinkReason = 'refused' | 'unreachable' | null
export type PhoneLinkSnapshot = {
  state: PhoneLinkState
  host: string
  reason: PhoneLinkReason
}

/** Only addresses on the user's own network (or an adb forward on this PC) are ever dialled. */
export function isLocalPhoneAddress(host: unknown): host is string {
  if (typeof host !== 'string' || net.isIPv4(host) === false) return false
  const [a, b] = host.split('.').map(Number) as [number, number]
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  )
}

function dial(host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port, allowHalfOpen: true })
    const timer = setTimeout(() => {
      sock.destroy()
      reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
    }, timeoutMs)
    const onError = (err: Error): void => {
      clearTimeout(timer)
      sock.destroy()
      reject(err)
    }
    sock.once('error', onError)
    sock.once('connect', () => {
      clearTimeout(timer)
      sock.off('error', onError)
      resolve(sock)
    })
  })
}

/** Neighbours in the /24 of each private interface. Hotspots and home routers both fit this. */
export function localScanHosts(ifaces = os.networkInterfaces()): string[] {
  const hosts = new Set<string>()
  const own = new Set<string>()
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      if (i.family !== 'IPv4' || i.internal || !isLocalPhoneAddress(i.address)) continue
      if (i.address.startsWith('169.254.')) continue
      own.add(i.address)
      const base = i.address.split('.').slice(0, 3).join('.')
      for (let n = 1; n < 255; n++) hosts.add(`${base}.${n}`)
    }
  }
  return [...hosts].filter((h) => !own.has(h))
}

export async function findPhone(
  hosts = localScanHosts(),
  port = PHONE_SERVER_PORT
): Promise<string | null> {
  let found: string | null = null
  let next = 0
  const worker = async (): Promise<void> => {
    while (!found && next < hosts.length) {
      const host = hosts[next++]!
      try {
        const sock = await dial(host, port, SCAN_TIMEOUT_MS)
        sock.destroy()
        found ??= host
      } catch {
        // nobody there
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, hosts.length) }, worker))
  return found
}

/**
 * Events: 'ready' (socket waiting for take()), 'lost' (socket gone), 'change' (snapshot changed)
 */
export class PhoneNetLink extends EventEmitter {
  private host = ''
  private reason: PhoneLinkReason = null
  private socket: net.Socket | null = null
  private taken = false
  private timer: NodeJS.Timeout | null = null
  private generation = 0

  constructor(private readonly port = PHONE_SERVER_PORT) {
    super()
  }

  isEnabled(): boolean {
    return this.host !== ''
  }

  snapshot(): PhoneLinkSnapshot {
    const state = !this.host ? 'off' : this.socket ? 'connected' : 'searching'
    return { state, host: this.host, reason: this.reason }
  }

  /** Empty string switches the link off. */
  setTarget(host: string): void {
    const next = isLocalPhoneAddress(host) ? host : ''
    if (next === this.host) return
    this.generation++
    this.host = next
    this.reason = null
    this.clearTimer()
    const old = this.socket
    this.socket = null
    this.taken = false
    if (old) {
      old.destroy()
      this.emit('lost')
    }
    this.emit('change')
    if (next) void this.tryDial()
  }

  /** Hands the live socket to the session. Each socket can be taken once. */
  take(): net.Socket | null {
    if (!this.socket || this.taken || this.socket.destroyed) return null
    this.taken = true
    return this.socket
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private schedule(): void {
    this.clearTimer()
    if (!this.host) return
    this.timer = setTimeout(() => void this.tryDial(), REDIAL_MS)
  }

  private async tryDial(): Promise<void> {
    const gen = this.generation
    try {
      const sock = await dial(this.host, this.port, DIAL_TIMEOUT_MS)
      if (gen !== this.generation) {
        sock.destroy()
        return
      }
      this.socket = sock
      this.taken = false
      this.reason = null
      sock.on('error', () => {})
      sock.once('close', () => {
        if (this.socket !== sock) return
        this.socket = null
        this.taken = false
        this.emit('lost')
        this.emit('change')
        this.schedule()
      })
      this.emit('change')
      this.emit('ready')
    } catch (e) {
      if (gen !== this.generation) return
      const reason =
        (e as NodeJS.ErrnoException).code === 'ECONNREFUSED' ? 'refused' : 'unreachable'
      if (reason !== this.reason) {
        this.reason = reason
        this.emit('change')
      }
      this.schedule()
    }
  }
}

import { createRequire } from 'node:module'
import type * as net from 'node:net'
import { findPhone, isLocalPhoneAddress, localScanHosts, PhoneNetLink } from '../PhoneNetLink'
import { AAStack } from '../stack/index'

// Lets the .proto loader find the source tree outside a packaged app
vi.hoisted(() => {
  Object.assign(process, { resourcesPath: `${process.cwd()}/src/main/services/projection/driver` })
})

const require = createRequire(import.meta.url)
const { startFakePhone } = require('../../../../../../../scripts/tools/fake-phone.cjs') as {
  startFakePhone(
    port: number,
    onEvent: (name: string, data?: Buffer) => void
  ): net.Server & { phoneSocket?: net.Socket }
}

const wait = (link: PhoneNetLink, ev: string) => new Promise<void>((r) => link.once(ev, () => r()))

describe('PhoneNetLink', () => {
  test('accepts only local network IPv4 addresses', () => {
    for (const ok of ['192.168.1.25', '10.0.0.4', '172.20.10.3', '127.0.0.1'])
      expect(isLocalPhoneAddress(ok)).toBe(true)
    for (const bad of ['8.8.8.8', '172.32.0.1', '192.168.1', 'phone.local', '', null])
      expect(isLocalPhoneAddress(bad)).toBe(false)
  })

  test('scans neighbours but not this computer or public networks', () => {
    const iface = (address: string, internal = false) =>
      [{ address, family: 'IPv4', internal }] as never
    const hosts = localScanHosts({
      wifi: iface('192.168.1.10'),
      lo: iface('127.0.0.1', true),
      wan: iface('85.10.10.10')
    })
    expect(hosts).toHaveLength(253)
    expect(hosts).toContain('192.168.1.25')
    expect(hosts).not.toContain('192.168.1.10')
  })

  test('reports a refused server, connects once it starts, then reconnects after a drop', async () => {
    const link = new PhoneNetLink(5391)
    const refused = wait(link, 'change')
    link.setTarget('127.0.0.1')
    await refused
    await vi.waitFor(() => expect(link.snapshot().reason).toBe('refused'))

    const phone = startFakePhone(5391, () => {})
    await wait(link, 'ready')
    expect(link.snapshot().state).toBe('connected')
    expect(link.take()).not.toBeNull()
    expect(link.take()).toBeNull()

    await vi.waitFor(() => expect(phone.phoneSocket).toBeTruthy())
    const lost = wait(link, 'lost')
    phone.phoneSocket!.destroy()
    link.take()
    // The session normally reads the socket; without it only an RST or close is noticed
    ;(link as unknown as { socket: net.Socket }).socket.resume()
    ;(link as unknown as { socket: net.Socket }).socket.end()
    await lost
    expect(link.snapshot().reason).toBe('stalled')
    await wait(link, 'ready')
    link.setTarget('')
    expect(link.snapshot().state).toBe('off')
    phone.close()
  }, 20_000)

  test('finds the phone and completes the Android Auto handshake with it', async () => {
    const seen: string[] = []
    let services: Buffer | undefined
    const phone = startFakePhone(5392, (name, data) => {
      seen.push(name)
      if (name === 'services') services = data
    })
    let connections = 0
    phone.on('connection', () => connections++)
    const found = await findPhone(['127.0.0.1'], 5392)
    expect(found?.host).toBe('127.0.0.1')

    const link = new PhoneNetLink(5392)
    link.offer(found!.host, found!.socket)
    const ready = wait(link, 'ready')
    link.setTarget('127.0.0.1')
    await ready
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
    expect(seen).toEqual(expect.arrayContaining(['version', 'secure', 'auth', 'services']))
    // A real phone may ignore a second client, so searching must not use one up
    expect(connections).toBe(1)
    link.markRunning()
    expect(link.snapshot()).toMatchObject({ state: 'connected', reason: null })
    expect(services!.toString('latin1')).toContain('DriveDeck')
    link.setTarget('')
    aa.stop()
    phone.close()
  }, 20_000)
})

import { registerIpcHandle } from '@main/ipc/register'
import type { ProjectionIpcHost } from './types'

type Deps = Pick<
  ProjectionIpcHost,
  'getPhoneLink' | 'connectPhoneLink' | 'disconnectPhoneLink' | 'scanForPhone'
>

export function registerPhoneLinkIpc(host: Deps): void {
  registerIpcHandle('phone-link:state', async () => host.getPhoneLink())
  registerIpcHandle('phone-link:connect', async (_evt, ip: string) => host.connectPhoneLink(ip))
  registerIpcHandle('phone-link:disconnect', async () => host.disconnectPhoneLink())
  registerIpcHandle('phone-link:scan', async () => host.scanForPhone())
}

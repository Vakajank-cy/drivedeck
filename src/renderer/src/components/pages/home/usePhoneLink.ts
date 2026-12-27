import { useEffect, useState } from 'react'

export type PhoneLink = {
  state: 'off' | 'searching' | 'connected'
  host: string
  reason: 'refused' | 'unreachable' | 'stalled' | 'setup' | 'noUsb' | 'usbAuth' | 'usbBusy' | null
}

const OFF: PhoneLink = { state: 'off', host: '', reason: null }

export function usePhoneLink(): PhoneLink {
  const [link, setLink] = useState<PhoneLink>(OFF)

  useEffect(() => {
    let live = true
    let updated = false
    const ipc = window.projection?.ipc
    if (!ipc?.phoneLink) return
    void ipc.phoneLink.state().then((s) => {
      if (live && s && !updated) setLink(s)
    })
    const off = ipc.onEvent((_evt, ...args) => {
      const msg = args[0] as { type?: string; payload?: PhoneLink } | undefined
      if (msg?.type !== 'phoneLink' || !msg.payload) return
      updated = true
      setLink(msg.payload)
    })
    return () => {
      live = false
      off?.()
    }
  }, [])

  return link
}

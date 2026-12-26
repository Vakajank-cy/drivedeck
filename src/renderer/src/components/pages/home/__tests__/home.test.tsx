import { useStatusStore } from '@store/store'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '../../../../i18n'
import { Home } from '../Home'

const phoneLink = {
  state: vi.fn(async () => ({ state: 'off', host: '', reason: null })),
  connect: vi.fn(async (ip: string) => ({ ok: ip === '192.168.1.25' || ip === 'usb' })),
  disconnect: vi.fn(async () => {}),
  scan: vi.fn(async (): Promise<string | null> => null)
}
let emit: (m: unknown) => void = () => {}

describe('Home', () => {
  beforeEach(() => {
    ;(window as any).projection = {
      ipc: {
        phoneLink,
        onEvent: (cb: (e: unknown, m: unknown) => void) => {
          emit = (m) => cb(null, m)
          return () => {}
        }
      }
    }
  })
  afterEach(() => act(() => useStatusStore.setState({ isStreaming: false })))

  test('finds the phone, and explains when none is found', async () => {
    render(<Home />)
    fireEvent.click(screen.getByText('Wi-Fi'))
    fireEvent.click(screen.getByText('Find phone'))
    await screen.findByText(/No phone found/)
    phoneLink.scan.mockResolvedValueOnce('192.168.1.25')
    fireEvent.click(screen.getByText('Find phone'))
    await waitFor(() => expect(phoneLink.connect).toHaveBeenCalledWith('192.168.1.25'))
  })

  test('shows why the phone does not answer and lets the user disconnect', async () => {
    render(<Home />)
    act(() =>
      emit({
        type: 'phoneLink',
        payload: { state: 'searching', host: '192.168.1.25', reason: 'refused' }
      })
    )
    expect(await screen.findByText(/Do step 3/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Disconnect'))
    expect(phoneLink.disconnect).toHaveBeenCalled()
  })

  test('connects by USB and explains a missing approval', async () => {
    render(<Home />)
    fireEvent.click(screen.getByText('Connect by USB'))
    await waitFor(() => expect(phoneLink.connect).toHaveBeenCalledWith('usb'))
    act(() =>
      emit({ type: 'phoneLink', payload: { state: 'searching', host: 'usb', reason: 'usbAuth' } })
    )
    expect(await screen.findByText(/allow USB debugging/)).toBeInTheDocument()
  })

  test('covers nothing while video is streaming', () => {
    act(() => useStatusStore.setState({ isStreaming: true }))
    const { container } = render(<Home />)
    expect(container).toBeEmptyDOMElement()
  })
})

import CloseIcon from '@mui/icons-material/Close'
import { Box, ButtonBase, InputBase, Typography } from '@mui/material'
import { useLiviStore, useStatusStore } from '@store/store'
import { type CSSProperties, type FormEvent, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTransportState } from '../../navigation/useTransportState'
import { usePhoneLink } from './usePhoneLink'

const LANGS = ['lt', 'ru', 'en'] as const
const drag = { WebkitAppRegion: 'drag' } as CSSProperties
const noDrag = { WebkitAppRegion: 'no-drag' } as CSSProperties
const line = 'color-mix(in srgb, currentColor 16%, transparent)'
const focusRing = {
  '&.Mui-focusVisible, &:focus-visible': {
    outline: '2px solid var(--ui-highlight)',
    outlineOffset: '2px'
  }
}

const primaryButton = {
  height: 52,
  px: 3,
  fontFamily: 'inherit',
  borderRadius: '10px',
  fontSize: 17,
  fontWeight: 500,
  bgcolor: 'var(--ui-highlight)',
  color: '#14110a',
  '&.Mui-disabled': { opacity: 0.55 },
  ...focusRing
}
const quietButton = {
  ...primaryButton,
  bgcolor: 'transparent',
  color: 'text.primary',
  border: `1px solid ${line}`
}

export function StartScreen() {
  const { t, i18n } = useTranslation()
  const isStreaming = useStatusStore((s) => s.isStreaming)
  const savedIp = useLiviStore((s) => s.settings?.phoneIp ?? '')
  const carName = useLiviStore((s) => s.settings?.carName || 'DriveDeck')
  const saveSettings = useLiviStore((s) => s.saveSettings)
  const { dongleDetected } = useTransportState()
  const link = usePhoneLink()

  const [ip, setIp] = useState(savedIp === 'usb' ? '' : savedIp)
  const [chosen, setChosen] = useState<'usb' | 'wifi'>('usb')
  const [scanning, setScanning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState<'notFound' | 'badIp' | null>(null)

  useEffect(() => {
    if (!savedIp) return
    setChosen(savedIp === 'usb' ? 'usb' : 'wifi')
    if (savedIp !== 'usb') setIp(savedIp)
  }, [savedIp])

  // The video plane sits behind this window, so nothing may cover it while streaming
  if (isStreaming) return null

  const connect = async (address: string) => {
    const res = await window.projection.ipc.phoneLink.connect(address)
    setProblem(res.ok ? null : 'badIp')
  }

  const find = async () => {
    setProblem(null)
    setScanning(true)
    try {
      const host = await window.projection.ipc.phoneLink.scan()
      if (host) await connect(host)
      else setProblem('notFound')
    } finally {
      setScanning(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void connect(ip)
  }

  const linked = link.state !== 'off'
  const mode = linked ? (link.host === 'usb' ? 'usb' : 'wifi') : chosen
  const statusKey = (): string => {
    if (scanning) return 'finding'
    if (problem) return problem
    if (!linked) return ''
    if (link.reason === 'stalled') return 'stStalled'
    if (link.reason === 'setup') return 'stSetup'
    if (link.state === 'connected') return 'stConnected'
    if (link.reason === 'noUsb' || link.reason === 'usbAuth' || link.reason === 'usbBusy')
      return link.reason
    if (link.reason === 'refused') return mode === 'usb' ? 'usbRefused' : 'stRefused'
    if (mode === 'usb') return 'usbSearching'
    return link.reason === 'unreachable' ? 'stUnreachable' : 'stSearching'
  }
  const key = statusKey()
  const status = key && t(`start.${key}`, { host: link.host })
  const steps =
    mode === 'usb' ? ['usb1', 'usb2', 'usb3', 'usb4'] : ['step1', 'step2', 'step3', 'step4']

  return (
    <Box
      data-testid="start-screen"
      sx={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        color: 'text.primary'
      }}
    >
      <Box
        style={drag}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          height: 56,
          pl: 4,
          pr: 1,
          flex: 'none'
        }}
      >
        <Typography sx={{ fontSize: 19, fontWeight: 700, flex: 1 }}>DriveDeck</Typography>
        <Box style={noDrag} sx={{ display: 'flex' }}>
          {LANGS.map((code) => (
            <ButtonBase
              key={code}
              aria-pressed={i18n.language === code}
              onClick={() => void saveSettings({ language: code })}
              sx={{
                width: 48,
                height: 44,
                fontFamily: 'inherit',
                fontSize: 15,
                fontWeight: 500,
                borderRadius: '8px',
                color: i18n.language === code ? 'var(--ui-highlight)' : 'text.secondary',
                ...focusRing
              }}
            >
              {code.toUpperCase()}
            </ButtonBase>
          ))}
          <ButtonBase
            aria-label={t('start.close')}
            onClick={() => void window.app.quitApp()}
            sx={{ width: 48, height: 44, borderRadius: '8px', ...focusRing }}
          >
            <CloseIcon />
          </ButtonBase>
        </Box>
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', touchAction: 'pan-y', px: 4, pb: 3 }}>
        <Typography component="h1" sx={{ fontSize: 'clamp(28px, 3.4vw, 44px)', fontWeight: 700 }}>
          {t('start.title')}
        </Typography>
        <Typography sx={{ fontSize: 18, color: 'text.secondary', mb: 3 }}>
          {t('start.subtitle')}
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr)',
            '@media (max-width: 860px)': { gridTemplateColumns: 'minmax(0, 1fr)' }
          }}
        >
          <Box component="section" sx={{ borderTop: `1px solid ${line}`, pt: 2.5, pr: { md: 5 } }}>
            <Typography component="h2" sx={{ fontSize: 24, fontWeight: 700 }}>
              {t('start.android')}
            </Typography>
            <Typography sx={{ fontSize: 16, color: 'text.secondary' }}>
              {t('start.androidVia')}
            </Typography>

            <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
              {(['usb', 'wifi'] as const).map((m) => (
                <ButtonBase
                  key={m}
                  aria-pressed={mode === m}
                  disabled={linked || scanning}
                  onClick={() => {
                    setProblem(null)
                    setChosen(m)
                  }}
                  sx={{
                    height: 44,
                    px: 2,
                    fontFamily: 'inherit',
                    fontSize: 16,
                    fontWeight: 500,
                    borderRadius: '8px',
                    border: `1px solid ${mode === m ? 'var(--ui-highlight)' : line}`,
                    color: mode === m ? 'var(--ui-highlight)' : 'text.secondary',
                    ...focusRing
                  }}
                >
                  {t(m === 'usb' ? 'start.viaUsb' : 'start.viaWifi')}
                </ButtonBase>
              ))}
            </Box>

            <Box
              component="ol"
              sx={{ my: 2, pl: 3, fontSize: 17, lineHeight: 1.45, '& li': { mb: 0.75, pl: 0.5 } }}
            >
              {steps.map((step) => (
                <li key={step}>{t(`start.${step}`)}</li>
              ))}
            </Box>

            <Box
              component="form"
              onSubmit={onSubmit}
              sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}
            >
              {linked ? (
                <ButtonBase
                  key="disconnect"
                  type="button"
                  onClick={() => void window.projection.ipc.phoneLink.disconnect()}
                  sx={quietButton}
                >
                  {t('start.disconnect')}
                </ButtonBase>
              ) : mode === 'usb' ? (
                <ButtonBase
                  key="usb"
                  type="button"
                  onClick={() => void connect('usb')}
                  sx={primaryButton}
                >
                  {t('start.connectUsb')}
                </ButtonBase>
              ) : (
                <>
                  <ButtonBase
                    key="find"
                    type="button"
                    disabled={scanning}
                    onClick={() => void find()}
                    sx={primaryButton}
                  >
                    {scanning ? t('start.finding') : t('start.find')}
                  </ButtonBase>
                  <InputBase
                    value={ip}
                    onChange={(e) => setIp(e.target.value)}
                    placeholder={t('start.ip')}
                    inputProps={{ 'aria-label': t('start.ip'), spellCheck: false }}
                    sx={{
                      height: 52,
                      width: 210,
                      px: 2,
                      fontSize: 17,
                      borderRadius: '10px',
                      border: `1px solid ${line}`,
                      '&.Mui-focused': { borderColor: 'var(--ui-highlight)' }
                    }}
                  />
                  <ButtonBase type="submit" disabled={!ip.trim() || scanning} sx={quietButton}>
                    {t('start.connect')}
                  </ButtonBase>
                </>
              )}
            </Box>
            <Typography role="status" sx={{ mt: 1.5, minHeight: 48, fontSize: 16 }}>
              {status}
            </Typography>
            <ButtonBase
              onClick={() =>
                void window.projection.ipc.phoneLink.copyReport().then(() => setCopied(true))
              }
              sx={{
                mt: 1,
                py: 1,
                fontFamily: 'inherit',
                fontSize: 15,
                color: 'text.secondary',
                textDecoration: 'underline',
                textUnderlineOffset: '4px',
                ...focusRing
              }}
            >
              {copied ? t('start.reportCopied') : t('start.report')}
            </ButtonBase>
          </Box>

          <Box component="section" sx={{ borderTop: `1px solid ${line}`, pt: 2.5 }}>
            <Typography component="h2" sx={{ fontSize: 24, fontWeight: 700 }}>
              {t('start.iphone')}
            </Typography>
            <Typography sx={{ fontSize: 16, color: 'text.secondary' }}>
              {t('start.iphoneVia')}
            </Typography>
            <Typography
              sx={{
                my: 2,
                fontSize: 17,
                fontWeight: 500,
                color: dongleDetected ? 'var(--ui-highlight)' : 'text.primary'
              }}
            >
              {dongleDetected ? t('start.adapterOn') : t('start.adapterOff')}
            </Typography>
            <Typography sx={{ fontSize: 17, lineHeight: 1.45, mb: 1.5 }}>
              {dongleDetected ? t('start.adapterNext', { name: carName }) : t('start.iphoneNeed')}
            </Typography>
            {!dongleDetected && (
              <Typography sx={{ fontSize: 15, lineHeight: 1.45, color: 'text.secondary' }}>
                {t('start.adapterHint')}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

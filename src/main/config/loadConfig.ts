import type { Config } from '@shared/types'
import { DEFAULT_CONFIG } from '@shared/types'
import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { CONFIG_PATH } from './paths'
import { validate } from './validateConfig'

export function loadConfig(): Config {
  let fileConfig: Partial<Config> = {}

  if (existsSync(CONFIG_PATH)) {
    try {
      fileConfig = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
    } catch (e) {
      console.warn('[config] Failed to parse config.json, using defaults:', e)
    }
  }

  if (!fileConfig.language) {
    const os = (app.getPreferredSystemLanguages?.()[0] ?? '').slice(0, 2).toLowerCase()
    fileConfig = { ...fileConfig, language: os === 'lt' || os === 'ru' ? os : 'en' }
  }

  const merged = validate(fileConfig, DEFAULT_CONFIG)

  const needWrite =
    !existsSync(CONFIG_PATH) || JSON.stringify(fileConfig) !== JSON.stringify(merged)

  if (needWrite) {
    writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2))
    console.log('[config] Written corrected config.json')
  }

  return merged
}

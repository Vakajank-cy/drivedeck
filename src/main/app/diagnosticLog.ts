/**
 * Keeps the last log lines in memory so the user can copy them into a bug report.
 * Nothing is written to disk or sent anywhere.
 */
import os from 'node:os'
import { format } from 'node:util'

const MAX_LINES = 400
const MAX_LENGTH = 220
const lines: string[] = []

export function installDiagnosticLog(): void {
  for (const level of ['log', 'warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      const text = format(...args)
      lines.push(`${new Date().toISOString().slice(11, 23)} ${text.slice(0, MAX_LENGTH)}`)
      if (lines.length > MAX_LINES) lines.shift()
      original(...args)
    }
  }
}

export function diagnosticReport(version: string, link: unknown): string {
  const nets = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list ?? [])
      .filter((i) => i.family === 'IPv4' && !i.internal)
      .map((i) => `${name} ${i.address}`)
  )
  return [
    `DriveDeck ${version}, ${os.platform()} ${os.release()}`,
    `Network: ${nets.join('; ') || 'none'}`,
    `Phone link: ${JSON.stringify(link)}`,
    ...lines
  ].join('\n')
}

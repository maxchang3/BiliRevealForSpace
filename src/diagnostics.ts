import { GM_info } from '$'

type Field = string | number | boolean | null
type DiagnosticEvent = { at: string; event: string } & Record<string, Field>

const events: DiagnosticEvent[] = []
const maxEvents = 50

export function record(event: string, fields: Record<string, Field> = {}) {
  const entry: DiagnosticEvent = { ...fields, at: new Date().toISOString(), event }
  events.push(entry)
  if (events.length > maxEvents) events.shift()
  console.info('[BiliRevealForSpace]', entry)
}

export function diagnosticReport(hasCredential: boolean) {
  return JSON.stringify(
    {
      scriptVersion: GM_info.script.version,
      manager: GM_info.scriptHandler,
      managerVersion: GM_info.version,
      hasCredential,
      events,
    },
    null,
    2,
  )
}

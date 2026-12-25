/**
 * Verificación temporal para entrar y aprobar sin internet. Solo existe para quien ya validó su PIN con el
 * servidor en este equipo, y caduca. Es menos segura que el servidor: por eso lo aprobado así queda por revisar.
 */
const CLAVE = 'comanda-pin-temporal'
const VIGENCIA_MS = 12 * 3600_000
const VUELTAS = 310_000
const MAX_FALLOS = 5
const BLOQUEO_MS = 5 * 60_000

interface Ficha { sal: string; hash: string; vence: number; fallos: number; hasta: number }
const leer = (): Record<string, Ficha> => {
  try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') } catch { return {} }
}
const guardar = (f: Record<string, Ficha>) => localStorage.setItem(CLAVE, JSON.stringify(f))
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

async function derivar(pin: string, sal: string): Promise<string> {
  const e = new TextEncoder()
  const k = await crypto.subtle.importKey('raw', e.encode(pin), 'PBKDF2', false, ['deriveBits'])
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(sal), iterations: VUELTAS }, k, 256)))
}

export async function recordarPin(usuarioId: string, pin: string): Promise<void> {
  if (!crypto.subtle) return
  const sal = hex(crypto.getRandomValues(new Uint8Array(16)))
  const hash = await derivar(pin, sal)
  guardar({ ...leer(), [usuarioId]: { sal, hash, vence: Date.now() + VIGENCIA_MS, fallos: 0, hasta: 0 } })
}
export function olvidarPin(usuarioId?: string): void {
  if (!usuarioId) return localStorage.removeItem(CLAVE)
  const f = leer()
  delete f[usuarioId]
  guardar(f)
}

/** Devuelve el error, o undefined si el PIN es correcto. */
export async function probarSinConexion(usuarioId: string, pin: string): Promise<string | undefined> {
  const f = leer()[usuarioId]
  if (!f || f.vence < Date.now() || !crypto.subtle) {
    if (f) olvidarPin(usuarioId)
    return 'Sin conexión con el servidor solo puede entrar quien ya usó su PIN en este equipo durante el turno.'
  }
  if (f.hasta > Date.now()) return `Demasiados intentos. Espera ${Math.ceil((f.hasta - Date.now()) / 1000)} s.`
  if ((await derivar(pin, f.sal)) === f.hash) {
    guardar({ ...leer(), [usuarioId]: { ...f, fallos: 0, hasta: 0 } })
    return
  }
  const fallos = f.fallos + 1
  const bloquea = fallos % MAX_FALLOS === 0
  guardar({ ...leer(), [usuarioId]: { ...f, fallos, hasta: bloquea ? Date.now() + BLOQUEO_MS : 0 } })
  return bloquea ? `Demasiados intentos. Espera ${BLOQUEO_MS / 1000} s.` : 'PIN incorrecto (sin conexión).'
}

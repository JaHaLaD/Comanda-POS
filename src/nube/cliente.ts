import type { SupabaseClient } from '@supabase/supabase-js'
import { pedir, revisarPuerta } from './local'
import { LOCAL } from './modo'

/** Ambos datos son públicos por diseño: la seguridad está en las reglas de la base (supabase/01_base.sql). */
export const URL_NUBE = 'https://zltazgtnccshyilxawey.supabase.co'
const CLAVE_PUBLICA = 'sb_publishable_txIb8bahKWKu2HlKrIxsnA_OxQSF64a'
const ESPERA_MS = 8000

let cliente: Promise<SupabaseClient> | undefined
/** Se descarga solo cuando hace falta: un equipo sin vincular no carga la librería. */
export const nube = (): Promise<SupabaseClient> => import.meta.env.MODE === 'servidor' ? Promise.reject(new Error('Sin nube')) :
  (cliente ??= import('@supabase/supabase-js').then((m) =>
    m.createClient(URL_NUBE, CLAVE_PUBLICA, { auth: { storageKey: 'comanda-equipo', detectSessionInUrl: false } })))

/** El servidor no respondió: se puede seguir en modo sin conexión. */
export const SIN_RED = Symbol('sin red')
export type Respuesta<T> = T | { error: string; codigo?: string } | typeof SIN_RED

export const conLimite = <T>(p: PromiseLike<T>): Promise<T | typeof SIN_RED> =>
  new Promise((res, rej) => {
    const t = setTimeout(() => res(SIN_RED), ESPERA_MS)
    p.then((v) => { clearTimeout(t); res(v) }, (e) => { clearTimeout(t); rej(e) })
  })

/** Un corte de red, un servidor caído o un proyecto en pausa se tratan igual. */
export const esCaida = (status: number | undefined) => !status || status >= 500

export async function llamar<T extends object>(funcion: string, datos: object = {}): Promise<Respuesta<T>> {
  if (LOCAL) {
    const r = await pedir(funcion, datos)
    if (!r) return SIN_RED
    if (r.estado === 401) void revisarPuerta()
    return r.datos as T
  }
  if (!navigator.onLine) return SIN_RED
  try {
    const c = await nube()
    const s = await conLimite(c.auth.getSession())
    if (s === SIN_RED || (s.error && esCaida(s.error.status))) return SIN_RED
    if (!s.data.session) return { error: 'Este equipo perdió su vinculación. Pide a un administrador que lo vincule de nuevo.', codigo: 'equipo' }
    const r = await conLimite(c.rpc(funcion, datos))
    if (r === SIN_RED || (r.error && esCaida(r.status))) return SIN_RED
    if (r.error?.code === 'PGRST202') return { error: 'Falta instalar la base de datos: ejecuta el texto en el SQL Editor de Supabase.' }
    if (r.error) return { error: `El servidor rechazó la solicitud (${r.error.code || r.status}).` }
    return r.data as T
  } catch {
    // Incluye no poder descargar la librería estando sin red.
    return SIN_RED
  }
}

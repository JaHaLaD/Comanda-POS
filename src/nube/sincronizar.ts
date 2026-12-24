import { create } from 'zustand'
import { describir, type Fila, type Movimiento } from '../domain/movimientos'
import { useStore } from '../store'
import { leerToken, vinculado } from '../store/almacen'
import type { Fallo } from '../store/base'
import { avisar } from '../ui/avisos'
import { conLimite, llamar, nube, SIN_RED } from './cliente'
import { refrescarEquipo } from './equipo'

/** Envía lo pendiente en orden y trae lo de los demás. Repetir un envío no duplica nada: el servidor reconoce cada movimiento. */

const CADA_MS = 20_000
const MAX_MOVIMIENTOS = 100
const MAX_LETRAS = 200_000
/** Con más tiempo que esto sin conectarse se descarga todo de nuevo: el servidor ya no reenvía lo cerrado hace días. */
const VIEJO_MS = 5 * 86_400_000

const S = () => useStore.getState()
/** Estado de la conexión, solo para mostrar. */
export const useConexion = create<{ red: boolean; error?: string }>(() => ({ red: true }))

interface Respuesta { vistos: string[]; rechazos: { id: string; motivo: string }[]; filas: Fila[]; cursor: number; mas: boolean }

export function loteDe(cola: Movimiento[]): Movimiento[] {
  let letras = 0
  const n = cola.slice(0, MAX_MOVIMIENTOS).findIndex((m, i) => (letras += JSON.stringify(m).length) > MAX_LETRAS && i > 0)
  return cola.slice(0, n < 0 ? MAX_MOVIMIENTOS : n)
}

const activa = () => vinculado() && S().sinc.activa && !S().sinc.soloLocal
let espera: ReturnType<typeof setTimeout> | undefined
let trabajando = false
let otraVez = false

async function vuelta(): Promise<void> {
  const { ultima, cursor } = S().sinc
  if (cursor && ultima && Date.now() - ultima > VIEJO_MS) S().sincDescargarTodo()
  for (;;) {
    if (!activa()) return
    const { cola, cursor: desde } = S().sinc
    const r = await llamar<Respuesta>('sincronizar', { p_movimientos: loteDe(cola), p_cursor: desde, p_token: leerToken(), p_equipo: navigator.userAgent.slice(0, 80) })
    if (r === SIN_RED) return useConexion.setState({ red: false, error: undefined })
    if ('error' in r) return useConexion.setState({ red: true, error: r.error })
    // Mientras viajaba la respuesta alguien pudo desvincular u otra pestaña recibir algo más nuevo.
    if (!vinculado() || !S().sinc.activa) return
    useConexion.setState({ red: true, error: undefined })
    if (S().sinc.cursor === desde) {
      const mios = S().sinc.cola.filter((m) => r.rechazos.some((x) => x.id === m.id))
      S().sincRecibir(r.filas, r.vistos, r.cursor, mios.map((m) => ({
        id: m.id, fecha: m.fecha, usuarioId: m.usuarioId, que: describir(m), motivo: r.rechazos.find((x) => x.id === m.id)!.motivo,
      })))
      for (const m of mios) avisar(`No se aplicó: ${describir(m)}. ${r.rechazos.find((x) => x.id === m.id)!.motivo}`, 'error')
      if (desde && r.filas.some((f) => f.t === 'usuarios' || f.t === 'perfiles')) void refrescarEquipo()
    }
    if (!r.mas && !S().sinc.cola.length) return
  }
}

/** Una sola vuelta a la vez, también entre pestañas del mismo equipo. */
export async function sincronizarAhora(): Promise<void> {
  if (!activa()) return
  if (trabajando) { otraVez = true; return }
  trabajando = true
  try {
    if (navigator.locks) await navigator.locks.request('comanda-sinc', { ifAvailable: true }, async (l) => { if (l) await vuelta() })
    else await vuelta()
  } finally {
    trabajando = false
    if (otraVez) { otraVez = false; programar() }
  }
}
function programar(ms = 300): void {
  clearTimeout(espera)
  espera = setTimeout(() => void sincronizarAhora(), ms)
}

export function vigilar(): () => void {
  const ya = () => programar(0)
  const visible = () => { if (document.visibilityState === 'visible') ya() }
  const cortada = () => useConexion.setState({ red: false })
  const dejar = useStore.subscribe((s, p) => {
    if (s.sinc.activa && !s.sinc.soloLocal && (s.sinc.cola.length > p.sinc.cola.length || !p.sinc.activa || p.sinc.soloLocal)) programar()
  })
  window.addEventListener('online', ya)
  window.addEventListener('offline', cortada)
  document.addEventListener('visibilitychange', visible)
  const t = setInterval(visible, CADA_MS)
  ya()
  return () => {
    dejar()
    clearInterval(t)
    window.removeEventListener('online', ya)
    window.removeEventListener('offline', cortada)
    document.removeEventListener('visibilitychange', visible)
  }
}

/** ¿Algún equipo ya subió la carta, las mesas y lo demás? */
export async function hayDatosEnLaNube(): Promise<boolean | { error: string }> {
  const sinRed = { error: 'Se necesita internet para esto. Revisa la conexión e intenta de nuevo.' }
  if (!navigator.onLine) return sinRed
  // Con la función instalada responde «sesión» o datos; si falta, explica qué hacer en Supabase.
  const prueba = await llamar<Respuesta>('sincronizar', { p_movimientos: [], p_cursor: Number.MAX_SAFE_INTEGER, p_token: leerToken(), p_equipo: '' })
  if (prueba === SIN_RED) return sinRed
  if ('error' in prueba) return { error: prueba.error }
  try {
    const r = await conLimite((await nube()).from('config').select('id'))
    if (r === SIN_RED || !r.data) return sinRed
    return r.data.length > 0
  } catch { return sinRed }
}

/** «subir» parte la nube con lo de este equipo; «bajar» reemplaza lo de este equipo por lo de la nube. */
export async function activarSinc(modo: 'subir' | 'subir_sin_ventas' | 'bajar'): Promise<Fallo> {
  const hay = await hayDatosEnLaNube()
  if (typeof hay === 'object') return hay.error
  if (hay !== (modo === 'bajar')) return hay ? 'Otro equipo acaba de subir sus datos. Vuelve a intentarlo para usar esos.' : 'Todavía no hay datos en la nube.'
  S().sincActivar(modo)
}

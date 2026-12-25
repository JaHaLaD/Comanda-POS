import type { RealtimeChannel } from '@supabase/supabase-js'
import { create } from 'zustand'
import { describir, type Fila, type Movimiento } from '../domain/movimientos'
import { useStore } from '../store'
import { plural } from '../lib/formato'
import { leerToken, vinculado } from '../store/almacen'
import type { Fallo } from '../store/base'
import { avisar } from '../ui/avisos'
import { conLimite, llamar, nube, SIN_RED } from './cliente'
import { refrescarEquipo } from './equipo'
import { revisarPuerta, usePuerta } from './local'
import { conRed, LOCAL, SIN_SERVIDOR } from './modo'

/** Envía lo pendiente en orden y trae lo de los demás. Repetir un envío no duplica nada: el servidor reconoce cada movimiento. */

const CADA_MS = 20_000
/** Con el aviso en vivo funcionando, la revisión periódica es solo un seguro. */
const CADA_VIVO_MS = 60_000
const MAX_MOVIMIENTOS = 100
const MAX_LETRAS = 200_000
/** Con más tiempo que esto sin conectarse se descarga todo de nuevo: el servidor ya no reenvía lo cerrado hace días. */
const VIEJO_MS = 5 * 86_400_000

const S = () => useStore.getState()
/** Estado de la conexión, solo para mostrar. */
export const useConexion = create<{ red: boolean; error?: string }>(() => ({ red: true }))

interface Respuesta { vistos: string[]; rechazos: { id: string; motivo: string }[]; filas: Fila[]; cursor: number; mas: boolean; alertas?: number }

export function loteDe(cola: Movimiento[]): Movimiento[] {
  let letras = 0
  const n = cola.slice(0, MAX_MOVIMIENTOS).findIndex((m, i) => (letras += JSON.stringify(m).length) > MAX_LETRAS && i > 0)
  return cola.slice(0, n < 0 ? MAX_MOVIMIENTOS : n)
}

const activa = () => vinculado() && S().sinc.activa && !S().sinc.soloLocal
let espera: ReturnType<typeof setTimeout> | undefined
let trabajando = false
let otraVez = false

/** Último cambio que anunció el servidor. */
let revAvisada = 0
let canal: RealtimeChannel | undefined
let vivo = false
let fuente: EventSource | undefined

function anunciada(rev: number): void {
  revAvisada = Math.max(revAvisada, rev || 0)
  // Lo que este equipo acaba de enviar también vuelve anunciado: eso ya lo tiene.
  if (!trabajando && revAvisada > S().sinc.cursor) programar(0)
}
function escucharLocal(): void {
  const f = fuente = new EventSource('/api/vivo')
  f.onopen = () => { if (fuente === f) { vivo = true; programar(0) } }
  f.onmessage = (e) => { if (fuente === f) anunciada(Number(e.data)) }
  // El navegador reintenta solo. Una vuelta averigua si se cayó el PC o si ya no hay permiso.
  f.onerror = () => { if (fuente === f && vivo) { vivo = false; programar(0) } }
}

/** Escucha la señal del servidor: avisa que hay novedades y se piden al momento, en vez de esperar la próxima revisión. */
async function escuchar(): Promise<void> {
  dejarDeEscuchar()
  if (LOCAL) return escucharLocal()
  try {
    const c = await nube()
    if (!activa() || canal) return
    await c.realtime.setAuth()
    if (!activa() || canal) return
    const mio = canal = c.channel(`pulso-${Date.now()}`)
    mio
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'pulso' }, ({ new: n }) => anunciada(Number(n.rev)))
      .subscribe((estado) => {
        if (canal !== mio) return
        vivo = estado === 'SUBSCRIBED'
        // Mientras no escuchaba pudo pasar algo.
        if (vivo) programar(0)
      })
  } catch { /* sin red: se reintenta en la próxima revisión */ }
}
function dejarDeEscuchar(): void {
  const c = canal
  canal = undefined
  fuente?.close()
  fuente = undefined
  vivo = false
  revAvisada = 0
  if (c) void nube().then((n) => n.removeChannel(c)).catch(() => {})
}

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
    // Solo viene cuando quien está en la pantalla administra el equipo.
    const alertas = r.alertas ?? 0
    if (alertas > usePuerta.getState().alertas) avisar(`${plural(alertas, 'intento de acceso', 'intentos de acceso')} por revisar en Configuración → Registro de accesos`, 'error')
    if (alertas !== usePuerta.getState().alertas) usePuerta.setState({ alertas })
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
    if (otraVez || revAvisada > S().sinc.cursor) { otraVez = false; programar() }
  }
}
function programar(ms = 120): void {
  clearTimeout(espera)
  espera = setTimeout(() => void sincronizarAhora(), ms)
}

export function vigilar(): () => void {
  if (LOCAL) void revisarPuerta()
  const ya = () => { programar(0); if (activa() && !vivo) void escuchar() }
  const revisar = () => {
    if (document.visibilityState !== 'visible' || !activa()) return
    if (!vivo || Date.now() - (S().sinc.ultima ?? 0) >= CADA_VIVO_MS) ya()
  }
  const visible = () => { if (document.visibilityState === 'visible') ya() }
  const cortada = () => (LOCAL ? programar(0) : useConexion.setState({ red: false }))
  const dejar = useStore.subscribe((s, p) => {
    const [antes, ahora] = [p, s].map((x) => x.sinc.activa && !x.sinc.soloLocal)
    if (ahora !== antes) { if (ahora) void escuchar(); else dejarDeEscuchar() }
    if (s.sinc.activa && !s.sinc.soloLocal && (s.sinc.cola.length > p.sinc.cola.length || !p.sinc.activa || p.sinc.soloLocal)) programar()
  })
  window.addEventListener('online', ya)
  window.addEventListener('offline', cortada)
  document.addEventListener('visibilitychange', visible)
  const t = setInterval(revisar, CADA_MS)
  ya()
  return () => {
    dejar()
    dejarDeEscuchar()
    clearInterval(t)
    window.removeEventListener('online', ya)
    window.removeEventListener('offline', cortada)
    document.removeEventListener('visibilitychange', visible)
  }
}

/** ¿Algún equipo ya subió la carta, las mesas y lo demás? */
export async function hayDatosEnLaNube(): Promise<boolean | { error: string }> {
  const sinRed = { error: SIN_SERVIDOR }
  if (!conRed()) return sinRed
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

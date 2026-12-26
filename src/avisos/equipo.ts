import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { visto, type Aviso, type Vistos } from '../domain/avisos'
import { FRECUENCIA, muestras, type Tono } from './tonos'

/** Cómo avisa este equipo. Cada celular o tablet guarda lo suyo; qué se avisa lo decide el local en Configuración. */

interface Ajustes {
  sonido: boolean
  tono: Tono
  /** De 0 a 1. En la app de Android manda el volumen de notificaciones del teléfono. */
  volumen: number
  vibrar: boolean
  pantalla: boolean
  /** Estaciones que atiende otro equipo: sus comandas nuevas no suenan aquí. */
  sinEstaciones: string[]
}
interface Equipo extends Ajustes { atendidos: Vistos }
export const useEquipo = create<Equipo>()(persist((): Equipo => ({ sonido: true, tono: 'campana', volumen: 1, vibrar: true, pantalla: false, sinEstaciones: [], atendidos: {} }), { name: 'comanda-avisos' }))

/** La app de Android, si Comanda está abierta dentro de ella. */
interface Puente {
  /** Ajustes en JSON. */
  ajustar: (json: string) => void
  /** Alguien partió (o terminó) su turno en este equipo: hay que seguir escuchando con la pantalla bloqueada. */
  turno: (activo: boolean) => void
  /** Los avisos ya se ven en la pantalla: no hace falta repetirlos como notificación. */
  mostrando: (si: boolean) => void
  atendido: (clave: string, desde: string) => void
  /** Lo respondido desde las notificaciones: {clave: desde}. */
  atendidos: () => string
  estado: () => string
  pedirPermiso: (cual: 'notificaciones' | 'bateria') => void
  probar: () => void
}
export const puente = (globalThis as { ComandaAndroid?: Puente }).ComandaAndroid
export interface EstadoApp { version: string; notificaciones: boolean; bateria: boolean; conectada: boolean }
export const estadoApp = (): EstadoApp | undefined => (puente ? JSON.parse(puente.estado()) as EstadoApp : undefined)

const MAX_ATENDIDOS = 400
export function atender(avisos: Pick<Aviso, 'clave' | 'desde'>[]): void {
  useEquipo.setState((e) => {
    const x: Vistos = { ...e.atendidos }
    for (const a of avisos) if (!visto(x, a.clave, a.desde)) x[a.clave] = a.desde
    return { atendidos: Object.fromEntries(Object.entries(x).sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, MAX_ATENDIDOS)) }
  })
  for (const a of avisos) puente?.atendido(a.clave, a.desde)
}
/** Al volver a la app, lo que se respondió en la pantalla bloqueada. */
export function traerAtendidos(): void {
  if (puente) atender(Object.entries(JSON.parse(puente.atendidos()) as Vistos).filter(([k, d]) => !visto(useEquipo.getState().atendidos, k, d)).map(([clave, desde]) => ({ clave, desde })))
}

let audio: AudioContext | undefined
/** Los navegadores no dejan sonar nada hasta el primer toque en la página. */
export function despertarAudio(): void {
  audio ??= new AudioContext()
  if (audio.state !== 'running') void audio.resume().catch(() => {})
}
const listos = new Map<Tono, AudioBuffer>()
/** Devuelve si de verdad pudo sonar. */
export async function sonar(): Promise<boolean> {
  const { tono, volumen } = useEquipo.getState()
  if (!audio) return false
  if (audio.state !== 'running') await Promise.race([audio.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 300))])
  if ((audio.state as string) !== 'running') return false
  let b = listos.get(tono)
  if (!b) {
    const x = muestras(tono)
    b = audio.createBuffer(1, x.length, FRECUENCIA)
    b.copyToChannel(x, 0)
    listos.set(tono, b)
  }
  const [fuente, nivel] = [audio.createBufferSource(), audio.createGain()]
  fuente.buffer = b
  nivel.gain.value = volumen
  fuente.connect(nivel).connect(audio.destination)
  fuente.start()
  return true
}
export const puedeVibrar = typeof navigator !== 'undefined' && 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches
export function llamarAtencion(): void {
  const e = useEquipo.getState()
  if (e.sonido) void sonar()
  if (e.vibrar && puedeVibrar) navigator.vibrate([250, 120, 250])
}

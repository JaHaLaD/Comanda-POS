import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Comanda } from '../../domain/types'
import { useStore } from '../../store'

/** Preferencias de este equipo, no del local: solo sirven donde hay impresora. */
interface Preferencias {
  /** Imprime las comandas de todos los equipos apenas llegan. */
  recibir: boolean
  /** Estaciones que imprime otro equipo. */
  sinEstaciones: string[]
  impresas: string[]
}
export const usePreferencias = create<Preferencias>()(persist((): Preferencias => ({ recibir: false, sinEstaciones: [], impresas: [] }), { name: 'comanda-impresion' }))

const MAX_IMPRESAS = 3000
/** Al descargar todo de nuevo llegan comandas viejas: esas no se imprimen. */
const VIEJA_MS = 12 * 3600_000

export const porImprimir = (comandas: Comanda[], ahora = Date.now()): Comanda[] => {
  const ya = new Set(usePreferencias.getState().impresas)
  return comandas.filter((k) => !ya.has(k.id) && ahora - Date.parse(k.creadaEn) < VIEJA_MS)
}
export const marcarImpresas = (ids: string[]) => usePreferencias.setState((p) => ({ impresas: [...p.impresas, ...ids].slice(-MAX_IMPRESAS) }))
/** Al encender, lo que ya estaba en cocina se da por impreso. */
export function recibirComandas(recibir: boolean): void {
  if (recibir) marcarImpresas(porImprimir(useStore.getState().comandas).map((k) => k.id))
  usePreferencias.setState({ recibir })
}
export const alternarEstacion = (id: string, imprime: boolean) =>
  usePreferencias.setState((p) => ({ sinEstaciones: imprime ? p.sinEstaciones.filter((x) => x !== id) : [...p.sinEstaciones, id] }))

const CLAVE_IMPRIMIR = 'comanda-imprimir-al-enviar'
/** Si este equipo ya imprime todo lo que llega, no debe imprimir otra vez lo que envía. */
export const imprimeAlEnviar = () => !usePreferencias.getState().recibir && localStorage.getItem(CLAVE_IMPRIMIR) === 'si'
export const guardarImprimeAlEnviar = (v: boolean) => localStorage.setItem(CLAVE_IMPRIMIR, v ? 'si' : 'no')

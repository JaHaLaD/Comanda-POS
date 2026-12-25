import { cargaInicial, recibir, vaciar, type Fila } from '../domain/movimientos'
import { uid } from '../lib/id'
import { ahoraIso, SINC_INICIAL, type Base, type Get, type Rechazo } from './base'

/** Escribe sin anotar movimientos: lo que llega del servidor no se le devuelve. */
export type Poner = (parcial: Partial<Base>) => void

/** Deja carta, mesas, inventario y configuración; quita lo vendido. */
export const sinVentas = (s: Base): Partial<Base> => ({
  cuentas: [], comandas: [], cajas: [], cierres: [], salidas: [], dias: [], reservas: [], turnos: s.turnos.filter((t) => !t.fin), autorizaciones: [], movimientosStock: [], compras: [],
  mesas: s.mesas.map(({ unionTemporal, unidaA, ...m }) => (unidaA && !unionTemporal ? { ...m, unidaA } : m)),
  contadores: { cuenta: 0, comanda: 0 },
})

export const sliceSinc = (poner: Poner, get: Get) => ({
  sincActivar(modo: 'subir' | 'subir_sin_ventas' | 'bajar'): void {
    const s = get()
    const sinc = { ...SINC_INICIAL, activa: true }
    if (modo === 'bajar') return poner({ ...vaciar(s, []), contadores: { cuenta: 0, comanda: 0 }, sinc, edicionPlano: null })
    const limpio: Partial<Base> = modo === 'subir' ? {} : sinVentas(s)
    const cola = cargaInicial({ ...s, ...limpio }).map((cambios) => ({ id: uid(), fecha: ahoraIso(), usuarioId: s.usuarioId ?? '—', cambios }))
    poner({ ...limpio, sinc: { ...sinc, cola } })
  },
  sincRecibir(filas: Fila[], vistos: string[], cursor: number, rechazos: Rechazo[]): void {
    const s = get()
    const cola = vistos.length ? s.sinc.cola.filter((m) => !vistos.includes(m.id)) : s.sinc.cola
    const nuevos = filas.filter((f) => f.orden !== undefined)
    const orden = nuevos.length ? { ...s.sinc.orden, ...Object.fromEntries(nuevos.map((f) => [f.id, f.orden!])) } : s.sinc.orden
    poner({
      ...(filas.length && recibir(s, filas, cola, orden)),
      sinc: { ...s.sinc, cola, orden, cursor, ultima: Date.now(), rechazos: rechazos.length ? [...rechazos, ...s.sinc.rechazos].slice(0, 50) : s.sinc.rechazos },
    })
  },
  sincDescargarTodo(): void {
    const s = get()
    poner({ ...vaciar(s, s.sinc.cola), sinc: { ...s.sinc, cursor: 0 } })
  },
  sincSoloLocal: (soloLocal: boolean) => poner({ sinc: { ...get().sinc, soloLocal } }),
  sincOlvidarRechazo: (id: string) => poner({ sinc: { ...get().sinc, rechazos: get().sinc.rechazos.filter((r) => r.id !== id) } }),
  sincApagar: () => poner({ sinc: SINC_INICIAL }),
})

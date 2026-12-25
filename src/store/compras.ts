import { efecto, faltasDe, idCompra, nombreDocumento, revisarBorrador, type Borrador } from '../domain/compras'
import { rendimientoDe, revisarConteo } from '../domain/insumos'
import { stockTotal } from '../domain/stock'
import type { Compra } from '../domain/types'
import { num } from '../lib/formato'
import { uid } from '../lib/id'
import { ahoraIso, moverStock, type Fallo, type Get, type Set } from './base'

export const sliceCompras = (set: Set, get: Get) => ({
  /** Único camino para que una compra entre a bodega: con todas sus líneas contadas por una persona. */
  confirmarCompra(b: Borrador): Fallo {
    const s = get()
    const e = revisarBorrador(b, s.insumos)
    if (e) return e
    const id = idCompra(b, uid())
    if (s.compras.some((c) => c.id === id)) return `Ya se ingresó ${nombreDocumento(b.documento).toLowerCase()} N° ${b.numero} de ${b.proveedor}.`
    const lineas = b.lineas.map(({ revisada: _r, dudosa: _d, fuera, vence, ...l }) => ({
      ...l, descripcion: l.descripcion.trim() || s.insumos.find((i) => i.id === l.insumoId)?.nombre || 'Sin nombre', insumoId: fuera ? '' : l.insumoId,
      rendimiento: rendimientoDe(s.insumos.find((i) => i.id === l.insumoId) ?? {}), ...(vence && !fuera && { vence }),
    }))
    const rut = b.rut?.trim()
    const compra: Compra = {
      id, fecha: ahoraIso(), usuarioId: s.usuarioId ?? '—', documento: b.documento, numero: b.numero.trim(), proveedor: b.proveedor.trim(), ...(rut && { rut }),
      emitida: b.emitida, origen: b.origen, bodegaId: b.bodegaId, lineas, incompleta: faltasDe(lineas).length > 0,
    }
    set((d) => {
      const cambios = efecto(lineas, d.insumos, stockTotal)
      for (const [insumoId, { entra, costo }] of cambios) {
        d.insumos.find((i) => i.id === insumoId)!.costo = costo
        moverStock(d, insumoId, b.bodegaId, entra, `Compra a ${compra.proveedor}${compra.numero && ` N° ${compra.numero}`}`)
      }
      d.compras.unshift(compra)
    })
  },
  resolverReclamo: (id: string) =>
    set((s) => { const c = s.compras.find((x) => x.id === id); if (c?.incompleta) c.reclamo = { fecha: ahoraIso(), usuarioId: s.usuarioId ?? '—' } }),
  /** Lo que estaba por vencer ya se usó, o se botó y hay que descontarlo. */
  cerrarLote: (compraId: string, lineaId: string, botar = 0) =>
    set((s) => {
      const c = s.compras.find((x) => x.id === compraId)
      const l = c?.lineas.find((x) => x.id === lineaId)
      if (!c || !l || c.agotadas?.includes(lineaId)) return
      c.agotadas = [...(c.agotadas ?? []), lineaId]
      if (botar > 0) moverStock(s, l.insumoId, c.bodegaId, -botar, 'Merma por vencimiento')
    }),
  contarStock(insumoId: string, bodegaId: string, contado: number, motivo: string): Fallo {
    const i = get().insumos.find((x) => x.id === insumoId)
    if (!i) return 'Ese insumo ya no existe.'
    if (!(contado >= 0)) return 'Revisa la cantidad contada.'
    const r = revisarConteo(i, i.stock[bodegaId] ?? 0, contado, get().config)
    if (r.fuera && !motivo.trim()) return 'La diferencia supera la tolerancia: escribe el motivo.'
    set((s) => moverStock(s, insumoId, bodegaId, r.delta, r.fuera ? `Conteo fuera de tolerancia (${r.pct > 0 ? '+' : ''}${num(Math.round(r.pct))}%): ${motivo.trim()}` : 'Conteo físico', r.fuera))
  },
})

import { congelarCompartidos } from '../domain/cuenta'
import { abierta, choqueReserva, cuentaDeMesa, grupoDe } from '../domain/mesas'
import type { Cuenta, Mesa, Reserva } from '../domain/types'
import { uid } from '../lib/id'
import { ahoraIso, autorizacionValida, usarAutorizacion, type Base, type Fallo, type Get, type Set } from './base'

const SIN_PERMISO = 'Primero autoriza la edición del plano.'

export function nuevaCuenta(s: Base, datos: Pick<Cuenta, 'canal'> & Partial<Cuenta>): Cuenta {
  s.contadores.cuenta++
  const c: Cuenta = {
    id: uid(), folio: s.contadores.cuenta, garzonId: s.usuarioId!, estado: 'abierta', comensales: [], lineas: [], pagos: [],
    padrinos: {}, subgrupos: [], abiertaEn: ahoraIso(), ...datos,
  }
  s.cuentas.push(c)
  return s.cuentas[s.cuentas.length - 1]
}

/** Pasa todo a la primera cuenta y quita las demás. */
function juntar(d: Base, cuentas: Cuenta[]): void {
  const [destino, ...otras] = cuentas
  if (!otras.length) return
  cuentas.forEach(congelarCompartidos)
  for (const c of otras) {
    destino.comensales.push(...c.comensales)
    destino.lineas.push(...c.lineas)
    destino.pagos.push(...c.pagos)
    Object.assign(destino.padrinos, c.padrinos)
    destino.subgrupos.push(...c.subgrupos)
    for (const [k, v] of Object.entries(c.notasEstacion ?? {}))
      destino.notasEstacion = { ...destino.notasEstacion, [k]: [destino.notasEstacion?.[k], v].filter(Boolean).join(' · ') }
    destino.partes = undefined
    if (c.abiertaEn < destino.abiertaEn) destino.abiertaEn = c.abiertaEn
    if ((c.ultimoPedidoEn ?? '') > (destino.ultimoPedidoEn ?? '')) destino.ultimoPedidoEn = c.ultimoPedidoEn
    for (const k of d.comandas) if (k.cuentaId === c.id) k.cuentaId = destino.id
  }
  const fuera = new Set(otras.map((c) => c.id))
  d.cuentas = d.cuentas.filter((c) => !fuera.has(c.id))
}

export const sliceSalon = (set: Set, get: Get) => ({
  elegirVista: (v: 'cuadricula' | 'plano') => set((s) => void (s.vistaMesas[s.usuarioId!] = v)),

  abrirEdicionPlano(autId: string): Fallo {
    if (!autorizacionValida(get(), autId, 'aut_editar_plano')) return 'Autorización no válida.'
    set((s) => { usarAutorizacion(s, autId); s.edicionPlano = autId })
  },
  cerrarEdicionPlano: () => set((s) => void (s.edicionPlano = null)),

  guardarMesa(m: Omit<Mesa, 'id' | 'unidaA' | 'unionTemporal'> & { id?: string }): Fallo {
    if (!get().edicionPlano) return SIN_PERMISO
    if (!m.nombre.trim()) return 'Escribe un nombre para la mesa.'
    if (get().mesas.some((x) => x.id !== m.id && x.nombre.toLowerCase() === m.nombre.trim().toLowerCase()))
      return 'Ya existe una mesa con ese nombre.'
    const actual = get().mesas.find((x) => x.id === m.id)
    if (actual && actual.zonaId !== m.zonaId && grupoDe(actual, get().mesas).length > 1) return 'Divide la mesa antes de cambiarla de zona.'
    set((s) => {
      const previa = s.mesas.find((x) => x.id === m.id)
      if (previa) Object.assign(previa, m, { nombre: m.nombre.trim() })
      else s.mesas.push({ ...m, id: uid(), nombre: m.nombre.trim() })
    })
  },
  moverMesa(id: string, x: number, y: number) {
    if (!get().edicionPlano) return
    set((s) => {
      const m = s.mesas.find((k) => k.id === id)
      if (m) { m.x = x; m.y = y }
    })
  },
  eliminarMesa(id: string): Fallo {
    const s = get()
    if (!s.edicionPlano) return SIN_PERMISO
    const mesa = s.mesas.find((m) => m.id === id)
    if (!mesa) return
    if (mesa.unidaA || s.mesas.some((m) => m.unidaA === id)) return 'Divide la mesa antes de quitarla.'
    if (cuentaDeMesa(id, s.cuentas)) return 'La mesa tiene una cuenta abierta.'
    if (s.reservas.some((r) => r.estado === 'pendiente' && r.mesaIds.includes(id))) return 'La mesa tiene reservas pendientes.'
    set((d) => void (d.mesas = d.mesas.filter((m) => m.id !== id)))
  },
  guardarZona(id: string | undefined, nombre: string): Fallo {
    if (!get().edicionPlano) return SIN_PERMISO
    if (!nombre.trim()) return 'Escribe un nombre para la zona.'
    set((s) => {
      const z = s.zonas.find((x) => x.id === id)
      if (z) z.nombre = nombre.trim()
      else s.zonas.push({ id: uid(), nombre: nombre.trim() })
    })
  },
  eliminarZona(id: string): Fallo {
    if (!get().edicionPlano) return SIN_PERMISO
    if (get().zonas.length === 1) return 'Debe quedar al menos una zona.'
    if (get().mesas.some((m) => m.zonaId === id)) return 'Quita o mueve las mesas de la zona primero.'
    set((s) => void (s.zonas = s.zonas.filter((z) => z.id !== id)))
  },

  /** Une mesas en una sola. Si varias tienen cuenta abierta, sus comensales y consumos se juntan. */
  unirMesas(ids: string[]): Fallo {
    const s = get()
    if (!s.edicionPlano) return SIN_PERMISO
    const todas = [...new Set(ids.flatMap((id) => grupoDe(s.mesas.find((m) => m.id === id)!, s.mesas).map((m) => m.id)))]
    if (todas.length < 2) return 'Elige al menos dos mesas.'
    if (new Set(todas.map((id) => s.mesas.find((m) => m.id === id)!.zonaId)).size > 1) return 'Las mesas deben estar en la misma zona.'
    set((d) => {
      const cuentas = todas.map((id) => cuentaDeMesa(id, d.cuentas)).filter((c) => !!c)
      const principal = cuentas[0]?.mesaId ?? todas[0]
      for (const m of d.mesas) if (todas.includes(m.id)) { m.unidaA = m.id === principal ? undefined : principal; delete m.unionTemporal }
      juntar(d, cuentas)
    })
  },
  /** Dos equipos abrieron la misma mesa sin internet: sus comensales, consumos y pagos quedan en la más antigua. */
  juntarCuentas(mesaId: string): void {
    set((d) => juntar(d, d.cuentas.filter((c) => c.mesaId === mesaId && abierta(c))))
  },
  dividirMesas(id: string): Fallo {
    const s = get()
    if (!s.edicionPlano) return SIN_PERMISO
    const g = grupoDe(s.mesas.find((m) => m.id === id)!, s.mesas)
    if (g.length < 2) return 'La mesa no está unida a otra.'
    set((d) => { for (const m of d.mesas) if (m.unidaA === g[0].id) { delete m.unidaA; delete m.unionTemporal } })
  },

  abrirMesa(mesaId: string, nombres: string[], reservaId?: string): { id: string } | { error: string } {
    const s = get()
    if (cuentaDeMesa(mesaId, s.cuentas)) return { error: 'La mesa ya está abierta.' }
    if (!nombres.length) return { error: 'Indica cuántas personas son.' }
    let id = ''
    set((d) => {
      id = nuevaCuenta(d, {
        canal: 'mesa', mesaId, comensales: nombres.map((n, i) => ({ id: uid(), nombre: n.trim() || `Comensal ${i + 1}` })),
      }).id
      const r = d.reservas.find((x) => x.id === reservaId)
      if (!r) return
      r.estado = 'sentada'
      const base = d.mesas.find((m) => m.id === mesaId)!
      for (const m of d.mesas) {
        const suelta = !m.unidaA && !d.mesas.some((x) => x.unidaA === m.id) && !cuentaDeMesa(m.id, d.cuentas)
        if (r.mesaIds.includes(m.id) && m.id !== mesaId && m.zonaId === base.zonaId && suelta) {
          m.unidaA = mesaId
          m.unionTemporal = true
        }
      }
    })
    return { id }
  },

  guardarReserva(r: Omit<Reserva, 'id' | 'estado'> & { id?: string }): Fallo {
    if (!r.nombre.trim()) return 'Escribe el nombre de la reserva.'
    if (!r.telefono.trim()) return 'Escribe un teléfono de contacto.'
    if (Number.isNaN(new Date(r.fechaHora).getTime())) return 'Elige fecha y hora.'
    if (!r.mesaIds.length) return 'Asigna al menos una mesa.'
    const choque = choqueReserva(r, get().reservas)
    if (choque) return `Choca con la reserva de ${choque.nombre} en la misma mesa (menos de 2 horas de diferencia).`
    set((s) => {
      const previa = s.reservas.find((x) => x.id === r.id)
      if (previa) Object.assign(previa, r)
      else s.reservas.push({ ...r, id: uid(), estado: 'pendiente' })
    })
  },
  estadoReserva: (id: string, estado: Reserva['estado']) =>
    set((s) => {
      const r = s.reservas.find((x) => x.id === id)
      if (r) r.estado = estado
    }),
})

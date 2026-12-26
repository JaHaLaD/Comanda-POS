import {
  activos, borradores, brutoLinea, cobrables, congelarCompartidos, crearLinea, destinoDe, mismoPedido, participantes, raizDe, saldoCuenta, saldos, separar,
  totalLinea, vincularPadrino,
} from '../domain/cuenta'
import { colorNuevo, conColores } from '../domain/colores'
import { redondeoEfectivo, repartir } from '../domain/dinero'
import { grupoDe, nombreGrupo } from '../domain/mesas'
import { aplicar2x1, fueraDeHorario, GRACIA } from '../domain/promos'
import { CENTRAL, consumoDe, faltantes, porciones } from '../domain/stock'
import { conClave } from '../domain/reparto'
import { cabeceraDe, nombresDe } from '../domain/ticket'
import { jornadaDe } from '../domain/tiempo'
import type { Canal, Cliente, Cuenta, EstadoItem, MetodoPago, ModSeleccionado, Producto } from '../domain/types'
import { uid } from '../lib/id'
import {
  ahoraIso, autorizacionValida, cajaAbierta, cuentaDe, dejariaSobrepago, moverStock, MSJ_SOBREPAGO, usarAutorizacion,
  type Base, type Fallo, type Get, type Set,
} from './base'
import { nuevaCuenta } from './salon'

export type Descuento = { tipo: 'porcentaje' | 'monto' | 'cortesia'; valor: number; motivo: string; lineaId?: string }

function enviarBorradores(s: Base, c: Cuenta): void {
  const lineas = borradores(c)
  if (!lineas.length) return
  const ahora = ahoraIso()
  s.contadores.comanda++
  const mesa = s.mesas.find((m) => m.id === c.mesaId)
  const nombreMesa = mesa && nombreGrupo(grupoDe(mesa, s.mesas))
  const items = lineas.flatMap((l) => {
    const prod = s.productos.find((p) => p.id === l.productoId)!
    l.insumos = consumoDe(prod, l.mods, l.cantidad, s.config.bodega)
    for (const k of l.insumos) moverStock(s, k.insumoId, k.bodegaId, -k.cantidad, `Comanda #${s.contadores.comanda}`)
    if (l.insumos.length) l.costoUnit = l.insumos.reduce((a, k) => a + k.cantidad * (s.insumos.find((i) => i.id === k.insumoId)?.costo ?? 0), 0) / l.cantidad
    l.estado = 'comandada'
    l.enviadaEn = ahora
    const comensal = c.comensales.find((x) => x.id === l.comensalId)?.nombre ?? (c.canal === 'mesa' ? 'Compartido' : '')
    return prod.componentes.map((k) => ({
      id: uid(), lineaId: l.id, estacionId: k.estacionId, nombre: k.nombre,
      parteDe: prod.componentes.length > 1 ? prod.nombre : undefined, cantidad: l.cantidad,
      mods: l.mods
        .filter((m) => {
          const solo = prod.pasos.find((p) => p.id === m.pasoId)?.componenteId
          return !solo || solo === k.id
        })
        .map((m) => m.nombre),
      nota: l.nota, comensal, comensales: nombresDe(c, l), estado: 'pendiente' as const,
    }))
  })
  const usadas = new Set(items.map((i) => i.estacionId))
  s.comandas.push({
    id: uid(), numero: s.contadores.comanda, cuentaId: c.id, canal: c.canal, destino: destinoDe(c, nombreMesa),
    cabecera: cabeceraDe(c, s.zonas.find((z) => z.id === mesa?.zonaId)?.nombre, nombreMesa), garzonId: s.usuarioId ?? c.garzonId, creadaEn: ahora,
    notas: Object.fromEntries(Object.entries(c.notasEstacion ?? {}).flatMap(([k, v]) => (usadas.has(k) && v.trim() ? [[k, v.trim()]] : []))), items,
  })
  delete c.notasEstacion
  c.ultimoPedidoEn = ahora
  c.estado = 'abierta'
}

type CobroEn = { monto: number; propina: number; metodo: MetodoPago; recibido?: number; habitacion?: string; etiqueta: string; salidaId?: string; cajaId: string; ids: string[]; debe: Record<string, number> }
/** Anota un pago ya revisado. */
export function cobrarEn(e: Base, d: Cuenta, { ids, debe, recibido, habitacion, salidaId, ...p }: CobroEn): void {
  const partes = repartir(p.monto, ids.map((x) => debe[x]))
  enviarBorradores(e, d)
  congelarCompartidos(d)
  const ahora = new Date()
  d.pagos.push({
    id: uid(), fecha: ahora.toISOString(), jornada: jornadaDe(ahora, e.config.horaCorte), cajaId: p.cajaId, usuarioId: e.usuarioId!,
    metodo: p.metodo, monto: p.monto, propina: p.propina, redondeo: p.metodo === 'efectivo' ? redondeoEfectivo(p.monto + p.propina) : 0, recibido, habitacion, etiqueta: p.etiqueta,
    ...(salidaId && { salidaId }), cubre: Object.fromEntries(ids.map((x, i) => [x, partes[i]])),
  })
}
/** Lo que queda por pagar, de una vez. */
export function cobrarTodo(e: Base, d: Cuenta, metodo: MetodoPago, cajaId: string, etiqueta: string, salidaId?: string): void {
  const debe = saldos(d)
  const ids = Object.keys(debe).filter((x) => debe[x] > 0)
  const monto = ids.reduce((a, x) => a + debe[x], 0)
  if (monto > 0) cobrarEn(e, d, { monto, propina: 0, metodo, etiqueta, salidaId, cajaId, ids, debe })
}
/** Cierra y libera la mesa. Sin consumo queda anulada en vez de cerrada. */
export function cerrarEn(s: Base, d: Cuenta): void {
  d.estado = d.lineas.length || d.app ? 'cerrada' : 'anulada'
  d.cerradaEn = ahoraIso()
  for (const m of s.mesas) if (m.unionTemporal && m.unidaA === d.mesaId) { delete m.unidaA; delete m.unionTemporal }
  // La boleta de lo vendido en una app la emite el local por su cuenta, según lo que acordó con ella.
  if (s.config.comprobantes === 'sii' && d.pagos.length && !d.app) d.boleta = 'pendiente_envio'
}

/** Revisa de una vez todo lo que está por enviarse. */
function revisarEnvio(s: Base, c: Cuenta): Fallo {
  const ls = borradores(c)
  for (const l of ls) {
    const p = s.productos.find((x) => x.id === l.productoId)
    if (!p) return `«${l.nombre}» ya no está en la carta. Quítalo del pedido.`
    if (p.agotadoManual && s.config.stockCero === 'bloquear') return `«${l.nombre}» está agotado.`
    // La venta de una app ya se hizo allá: se registra igual.
    const fuera = !c.app && fueraDeHorario(p, new Date(), GRACIA)
    if (fuera) return `«${l.nombre}» ya no se puede enviar. ${fuera}. Quítalo del pedido.`
  }
  if (s.config.stockCero !== 'bloquear') return
  const f = faltantes(
    ls.flatMap((l) => consumoDe(s.productos.find((p) => p.id === l.productoId)!, l.mods, l.cantidad, s.config.bodega)), s.insumos,
  )
  if (f.length) return `Sin stock suficiente de: ${f.join(', ')}.`
}

export const sliceCuentas = (set: Set, get: Get) => {
  const editar = (id: string, fn: (c: Cuenta, s: Base) => void) =>
    set((s) => {
      const c = cuentaDe(s, id)
      if (c) fn(c, s)
    })

  return {
    crearPedido(canal: Exclude<Canal, 'mesa'>, cliente?: Cliente, extra: Pick<Cuenta, 'reparto' | 'app'> = {}): string {
      let id = ''
      set((s) => {
        id = nuevaCuenta(s, { canal, cliente: cliente && conClave(cliente), ...extra, comensales: conColores([{ id: uid(), nombre: cliente?.nombre || 'Cliente' }]) }).id
      })
      return id
    },

    agregarComensal: (id: string, nombre = '') =>
      editar(id, (c) => {
        c.comensales.push({ id: uid(), nombre: nombre.trim() || `Comensal ${c.comensales.length + 1}`, color: colorNuevo(activos(c)) })
      }),
    renombrarComensal: (id: string, comensalId: string, nombre: string) =>
      editar(id, (c) => {
        const x = c.comensales.find((k) => k.id === comensalId)
        if (x && nombre.trim()) x.nombre = nombre.trim()
      }),
    retirarComensal(id: string, comensalId: string): Fallo {
      const c = cuentaDe(get(), id)
      if (!c) return
      const quien = c.comensales.find((x) => x.id === comensalId)
      if (!quien) return
      if (activos(c).length <= 1) return 'Es la última persona en la mesa. Cobra y cierra la cuenta.'
      const s = saldos({ ...c, comensales: c.comensales.map((x) => (x.id === comensalId ? { ...x, retirado: true } : x)) })
      const deuda = [comensalId, ...c.comensales.filter((x) => c.padrinos[x.id] === comensalId).map((x) => x.id)]
        .reduce((a, k) => a + (s[k] ?? 0), 0)
      if (deuda > 0 && !c.padrinos[comensalId]) return 'deuda'
      editar(id, (d) => {
        for (const l of d.lineas) if (l.estado === 'borrador' && l.comensalId === comensalId) l.comensalId = null
        const conHistoria =
          d.lineas.some((l) => l.comensalId === comensalId || l.compartidaEntre?.includes(comensalId)) ||
          d.pagos.some((p) => p.cubre[comensalId]) || Object.values(d.padrinos).includes(comensalId)
        if (conHistoria) d.comensales.find((x) => x.id === comensalId)!.retirado = true
        else {
          d.comensales = d.comensales.filter((x) => x.id !== comensalId)
          delete d.padrinos[comensalId]
          for (const g of d.subgrupos) g.comensalIds = g.comensalIds.filter((x) => x !== comensalId)
          d.subgrupos = d.subgrupos.filter((g) => g.comensalIds.length)
        }
      })
    },

    agregarProducto(
      id: string, prod: Producto, o: { comensalId?: string | null; para?: string | null | { comensalId: string; cantidad: number }[]; cantidad?: number; mods?: ModSeleccionado[]; nota?: string },
    ): Fallo {
      const s = get()
      const c = cuentaDe(s, id)
      if (!c) return 'La cuenta ya no existe.'
      const fuera = !c.app && fueraDeHorario(prod, new Date())
      if (fuera) return `«${prod.nombre}» no se vende a esta hora. ${fuera}.`
      // Para varios: las mismas opciones, cada uno con las suyas en su cuenta. Se agregan todas o ninguna.
      const partes = Array.isArray(o.para) ? o.para : [{ comensalId: o.para ?? o.comensalId ?? null, cantidad: o.cantidad ?? 1 }]
      const cantidad = partes.reduce((a, x) => a + x.cantidad, 0)
      if (s.config.stockCero === 'bloquear') {
        const enPedido = borradores(c).filter((l) => l.productoId === prod.id).reduce((a, l) => a + l.cantidad, 0)
        const quedan = porciones(prod, s.insumos, s.config.bodega)
        if (quedan < enPedido + cantidad)
          return quedan <= 0 ? `«${prod.nombre}» está agotado.` : `Solo quedan ${quedan} de «${prod.nombre}».`
      }
      editar(id, (d, e) => {
        for (const x of partes) {
          const nueva = crearLinea(prod, { mods: o.mods, nota: o.nota, ...x }, e.promociones, new Date())
          const igual = d.lineas.find((l) => mismoPedido(l, nueva))
          if (igual) igual.cantidad += x.cantidad
          else d.lineas.push(nueva)
        }
        aplicar2x1(d.lineas)
      })
    },
    cambiarCantidad(id: string, lineaId: string, delta: number): Fallo {
      const s = get()
      const c = cuentaDe(s, id)
      const l = c?.lineas.find((x) => x.id === lineaId)
      if (!c || !l || l.estado !== 'borrador') return
      const prod = s.productos.find((p) => p.id === l.productoId)
      const fuera = delta > 0 && prod && !c.app && fueraDeHorario(prod, new Date())
      if (fuera) return `No puedes sumar más «${l.nombre}». ${fuera}.`
      if (delta > 0 && prod && s.config.stockCero === 'bloquear') {
        const total = borradores(c).filter((x) => x.productoId === l.productoId).reduce((a, x) => a + x.cantidad, 0)
        if (porciones(prod, s.insumos, s.config.bodega) < total + delta) return `No queda más stock de «${l.nombre}».`
      }
      editar(id, (d) => {
        const k = d.lineas.find((x) => x.id === lineaId)!
        k.cantidad += delta
        if (k.cantidad <= 0) d.lineas = d.lineas.filter((x) => x.id !== lineaId)
        aplicar2x1(d.lineas)
      })
    },
    notaLinea: (id: string, lineaId: string, nota: string) =>
      editar(id, (c) => {
        const l = c.lineas.find((x) => x.id === lineaId)
        if (l?.estado === 'borrador') l.nota = nota.trim() || undefined
      }),
    /** Sin cantidad se mueve completa. */
    moverLinea(id: string, lineaId: string, comensalId: string | null, cantidad?: number): Fallo {
      const c = cuentaDe(get(), id)
      const actual = c?.lineas.find((x) => x.id === lineaId)
      if (!c || !actual || actual.estado === 'anulada') return 'Ese producto ya no está en el pedido.'
      const n = cantidad ?? actual.cantidad
      if (n < 1 || n > actual.cantidad) return 'Ya no quedan tantas unidades para mover.'
      if (comensalId === actual.comensalId) return
      const nuevaId = uid()
      const cambio = (d: Cuenta) => {
        let l = d.lineas.find((x) => x.id === lineaId)!
        if (n < l.cantidad) {
          const nueva = separar(l, n, nuevaId)
          if (l.estado === 'comandada') nueva.separadaDe = raizDe(l)
          d.lineas.splice(d.lineas.indexOf(l) + 1, 0, nueva)
          l = d.lineas.find((x) => x.id === nuevaId)!
        }
        l.comensalId = comensalId
        l.compartidaEntre = undefined
        const igual = d.lineas.find((x) => x.id !== l.id && mismoPedido(x, l))
        if (igual) {
          igual.cantidad += l.cantidad
          d.lineas = d.lineas.filter((x) => x.id !== l.id)
        }
        aplicar2x1(d.lineas)
        if (!comensalId && d.pagos.length && l.estado === 'comandada') l.compartidaEntre = participantes(d, l)
      }
      if (dejariaSobrepago(c, cambio)) return MSJ_SOBREPAGO
      editar(id, cambio)
    },
    descartarBorradores: (id: string) => editar(id, (c) => {
      c.lineas = c.lineas.filter((l) => l.estado !== 'borrador')
      delete c.notasEstacion
    }),
    /** Mensaje para una estación; sale con la próxima comanda si esa estación tiene productos. */
    notaEstacion: (id: string, estacionId: string, texto: string) =>
      editar(id, (c) => void (c.notasEstacion = { ...c.notasEstacion, [estacionId]: texto })),

    enviarComanda(id: string): Fallo {
      const s = get()
      const c = cuentaDe(s, id)
      if (!c || !borradores(c).length) return 'No hay productos nuevos para enviar.'
      const e = revisarEnvio(s, c)
      if (e) return e
      editar(id, (d, k) => enviarBorradores(k, d))
    },
    pedirCuenta: (id: string, pide: boolean) => editar(id, (c) => {
      c.estado = pide ? 'pidiendo_cuenta' : 'abierta'
      if (pide) c.cuentaPedidaEn = ahoraIso()
      else delete c.cuentaPedidaEn
    }),

    /** Si la estación aún no lo empieza, los insumos vuelven a bodega; si no, queda como merma. */
    anularLinea(id: string, lineaId: string, cantidad: number, motivo: string, autId: string): Fallo {
      const s = get()
      if (!autorizacionValida(s, autId, 'aut_anular')) return 'Autorización no válida.'
      const c = cuentaDe(s, id)
      const l = c?.lineas.find((x) => x.id === lineaId)
      if (!c || !l || l.estado !== 'comandada' || cantidad < 1 || cantidad > l.cantidad) return 'Ese plato ya no se puede anular.'
      const anuladaId = cantidad === l.cantidad ? lineaId : uid()
      const cambio = (d: Cuenta) => {
        const x = d.lineas.find((k) => k.id === lineaId)!
        if (cantidad === x.cantidad) {
          x.estado = 'anulada'
          x.motivoAnulacion = motivo
          return
        }
        d.lineas.push({ ...separar(x, cantidad, anuladaId), estado: 'anulada', motivoAnulacion: motivo })
      }
      if (dejariaSobrepago(c, cambio)) return MSJ_SOBREPAGO
      editar(id, (d, e) => {
        usarAutorizacion(e, autId)
        cambio(d)
        const items = e.comandas.flatMap((k) => k.items).filter((i) => i.lineaId === raizDe(l) && i.estado !== 'anulado')
        const sinEmpezar = items.every((i) => i.estado === 'pendiente')
        const an = d.lineas.find((k) => k.id === anuladaId)!
        if (sinEmpezar) for (const i of an.insumos) moverStock(e, i.insumoId, i.bodegaId, i.cantidad, `Anulación: ${an.nombre}`)
        for (const k of e.comandas)
          for (const i of [...k.items]) {
            if (i.lineaId !== raizDe(l) || i.estado === 'anulado') continue
            if (i.cantidad <= cantidad) i.estado = 'anulado'
            else {
              i.cantidad -= cantidad
              k.items.push({ ...i, id: uid(), lineaId: anuladaId, cantidad, estado: 'anulado' })
            }
          }
      })
    },

    /** Sin lineaId se reparte entre todo lo pedido hasta ahora. */
    aplicarDescuento(id: string, d: Descuento, autId: string): Fallo {
      const s = get()
      if (!autorizacionValida(s, autId, 'aut_descuento')) return 'Autorización no válida.'
      const c = cuentaDe(s, id)
      if (!c) return
      const cambio = (k: Cuenta) => {
        const ls = cobrables(k).filter((l) => !d.lineaId || l.id === d.lineaId)
        const totales = ls.map(totalLinea)
        const base = totales.reduce((a, b) => a + b, 0)
        const monto = d.tipo === 'cortesia' ? base : d.tipo === 'monto' ? d.valor : Math.round((base * d.valor) / 100)
        const partes = repartir(Math.min(base, monto), totales)
        ls.forEach((l, i) => {
          if (!partes[i]) return
          const suma = Math.min(brutoLinea(l) - l.descuento, partes[i])
          const motivo = `${d.tipo === 'cortesia' ? 'Cortesía' : d.tipo === 'porcentaje' ? `Descuento ${d.valor}%` : 'Descuento'}: ${d.motivo}`
          const junto = (previo?: string) => (previo && previo !== motivo ? `${previo} + ${motivo}` : motivo)
          l.descuento += suma
          if (d.lineaId) l.motivoDescuento = junto(l.motivoDescuento)
          else {
            l.descuentoCuenta = (l.descuentoCuenta ?? 0) + suma
            l.motivoCuenta = junto(l.motivoCuenta)
          }
        })
      }
      if (dejariaSobrepago(c, cambio)) return MSJ_SOBREPAGO
      editar(id, (k, e) => { usarAutorizacion(e, autId); cambio(k) })
    },
    consumoPersonal(id: string, usuarioId: string, autId: string): Fallo {
      const s = get()
      if (!autorizacionValida(s, autId, 'aut_consumo_personal')) return 'Autorización no válida.'
      const c = cuentaDe(s, id)
      if (!c) return
      if (c.pagos.length) return 'La cuenta ya tiene pagos: no puede pasar a consumo de personal.'
      const e = revisarEnvio(s, c)
      if (e) return e
      editar(id, (k, b) => {
        usarAutorizacion(b, autId)
        enviarBorradores(b, k)
        k.lineas.forEach((l) => { if (l.estado === 'comandada') l.consumoPersonal = true })
        k.consumoPersonalDe = usuarioId
      })
    },

    asignarPadrino: (id: string, ahijado: string, padrino: string | null) => editar(id, (c) => vincularPadrino(c, ahijado, padrino)),
    crearSubgrupo: (id: string, ids: string[]) =>
      editar(id, (c) => {
        const raices = [...new Set(ids.map((x) => c.padrinos[x] ?? x))]
        for (const g of c.subgrupos) g.comensalIds = g.comensalIds.filter((x) => !raices.includes(x))
        c.subgrupos = c.subgrupos.filter((g) => g.comensalIds.length)
        const n = Math.max(0, ...c.subgrupos.map((g) => Number(/\d+$/.exec(g.nombre)?.[0] ?? 0))) + 1
        c.subgrupos.push({ id: uid(), nombre: `Grupo ${n}`, comensalIds: raices })
      }),
    deshacerSubgrupo: (id: string, subgrupoId: string) =>
      editar(id, (c) => void (c.subgrupos = c.subgrupos.filter((g) => g.id !== subgrupoId))),

    registrarPago(
      id: string,
      p: { comensalIds?: string[]; monto: number; propina: number; metodo: MetodoPago; recibido?: number; habitacion?: string; etiqueta: string; partes?: number },
    ): Fallo {
      const s = get()
      const c = cuentaDe(s, id)
      const caja = cajaAbierta(s)
      if (!c || c.estado === 'cerrada') return 'La cuenta ya está cerrada.'
      if (!caja) return 'La caja está cerrada. Ábrela antes de cobrar.'
      if (borradores(c).length) {
        if (c.canal !== 'mostrador') return 'Hay productos sin enviar a cocina.'
        const e = revisarEnvio(s, c)
        if (e) return e
      }
      const debe = saldos(c)
      const ids = (p.comensalIds ?? Object.keys(debe)).filter((x) => (debe[x] ?? 0) > 0)
      const max = ids.reduce((a, x) => a + debe[x], 0)
      if (p.monto <= 0) return 'No hay nada por cobrar.'
      if (p.monto > max) return 'El monto supera lo que falta por pagar.'
      if (p.propina < 0) return 'La propina no puede ser negativa.'
      const redondeo = p.metodo === 'efectivo' ? redondeoEfectivo(p.monto + p.propina) : 0
      if (p.metodo === 'efectivo' && p.recibido !== undefined && p.recibido < p.monto + p.propina + redondeo)
        return 'El efectivo recibido no alcanza.'
      if ((p.metodo === 'app') !== !!c.app) return 'Ese medio de pago no corresponde a este pedido.'
      editar(id, (d, e) => {
        cobrarEn(e, d, { ...p, cajaId: caja.id, ids, debe })
        d.partes = p.partes
          ? { total: p.partes, pagadas: (d.partes?.total === p.partes ? d.partes.pagadas : 0) + 1 }
          : undefined
      })
    },

    cerrarCuenta(id: string): Fallo {
      const c = cuentaDe(get(), id)
      if (!c) return
      if (borradores(c).length) return 'Hay productos sin enviar a cocina.'
      if (saldoCuenta(c) > 0) return 'Todavía queda saldo por pagar.'
      editar(id, (d, s) => cerrarEn(s, d))
    },

    marcarItems: (itemIds: string[], estado: EstadoItem) =>
      set((s) => {
        for (const k of s.comandas) for (const i of k.items) {
          if (!itemIds.includes(i.id) || i.estado === 'anulado') continue
          if (estado === 'listo' && i.estado !== 'listo') i.listoEn = ahoraIso()
          else if (estado === 'pendiente' || estado === 'preparando') delete i.listoEn
          i.estado = estado
        }
      }),
    ajustarStock: (insumoId: string, bodegaId: string, delta: number, motivo: string) =>
      set((s) => moverStock(s, insumoId, bodegaId, delta, motivo)),
    transferirStock(insumoId: string, desde: string, hacia: string, cantidad: number): Fallo {
      const i = get().insumos.find((x) => x.id === insumoId)
      if (!i || desde === hacia || cantidad <= 0) return 'Revisa las bodegas y la cantidad.'
      if ((i.stock[desde] ?? 0) < cantidad) return 'No hay suficiente stock en la bodega de origen.'
      set((s) => {
        moverStock(s, insumoId, desde ?? CENTRAL, -cantidad, 'Transferencia')
        moverStock(s, insumoId, hacia, cantidad, 'Transferencia')
      })
    },
  }
}

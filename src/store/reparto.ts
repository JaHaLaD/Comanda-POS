import { borradores, crearLinea, pagado, raizDe, saldoCuenta } from '../domain/cuenta'
import { conClave, faseDe, olvidar, olvidarComanda, pagoDe, rendicionDe, repartoDe, type FichaCliente } from '../domain/reparto'
import type { Cliente, Cuenta, Parada, Reparto, VentaApp } from '../domain/types'
import { uid } from '../lib/id'
import { ahoraIso, autorizacionValida, cajaAbierta, cuentaDe, usarAutorizacion, type Base, type Fallo, type Get, type Set } from './base'
import { aplicar2x1, fueraDeHorario } from '../domain/promos'
import { cerrarEn, cobrarTodo } from './cuentas'

const SIN_CAJA = 'La caja está cerrada. Ábrela antes de seguir.'
const marcarEntregado = (s: Base, c: Cuenta) => {
  c.reparto = { envio: 0, ...c.reparto, entregadoEn: ahoraIso() }
  for (const k of s.comandas) if (k.cuentaId === c.id) for (const i of k.items) if (i.estado !== 'anulado' && i.estado !== 'entregado') i.estado = 'entregado'
}

export const sliceReparto = (set: Set, get: Get) => ({
  editarPedido(id: string, cliente: Cliente, reparto: Partial<Reparto>): Fallo {
    const c = cuentaDe(get(), id)
    if (!c || c.estado === 'cerrada') return 'El pedido ya está cerrado.'
    if (pagado(c) && reparto.envio !== undefined && reparto.envio !== (c.reparto?.envio ?? 0)) return 'El pedido ya tiene pagos: el envío no se puede cambiar.'
    set((s) => {
      const d = cuentaDe(s, id)!
      d.cliente = conClave(cliente)
      if (d.comensales.length === 1) d.comensales[0].nombre = cliente.nombre
      d.reparto = { envio: 0, ...d.reparto, ...reparto }
    })
  },

  despachar(ids: string[], repartidorId: string, cambio: number, turno: boolean): Fallo {
    const s = get()
    const caja = cajaAbierta(s)
    const r = repartoDe(s.config)
    const quien = r.repartidores.find((x) => x.id === repartidorId)
    if (!caja) return SIN_CAJA
    if (!quien) return 'Elige quién lleva el pedido.'
    if (!ids.length) return 'Elige al menos un pedido.'
    const previa = s.salidas.find((x) => !x.rendidaEn && x.repartidorId === repartidorId)
    if (previa && !previa.turno) return `${quien.nombre} todavía no rinde su salida anterior.`
    if (!turno && !previa && !(ids.length > 1 ? r.rinde.salida : r.rinde.pedido || r.rinde.salida)) return 'Esa forma de rendir está apagada en Configuración.'
    for (const id of ids) {
      const c = cuentaDe(s, id)
      if (!c || c.canal !== 'delivery' || faseDe(c, s.comandas) !== 'listo') return 'Uno de los pedidos ya no está listo para salir.'
    }
    set((d) => {
      let x = d.salidas.find((k) => k.id === previa?.id)
      if (x) { x.cambio += cambio; x.paradas.push(...ids.map((id) => ({ id }))) } else {
        x = { id: uid(), fecha: ahoraIso(), cajaId: caja.id, repartidorId, repartidor: quien.nombre, usuarioId: d.usuarioId!, ...(quien.usuarioId && { conductorId: quien.usuarioId }), cambio, ...(turno && { turno }), paradas: ids.map((id) => ({ id })) }
        d.salidas.unshift(x)
      }
      for (const id of ids) { const c = cuentaDe(d, id)!; c.reparto = { envio: 0, ...c.reparto, salidaId: x.id, pago: pagoDe(r, c.reparto?.envio ?? 0) } }
    })
  },
  marcarParada: (salidaId: string, cuentaId: string, cambio: Omit<Parada, 'id'>) =>
    set((s) => {
      const p = s.salidas.find((x) => x.id === salidaId && !x.rendidaEn)?.paradas.find((x) => x.id === cuentaId)
      if (p) Object.assign(p, cambio)
    }),
  /** Cobra lo entregado, devuelve a «Listo» lo que no se pudo entregar y cuadra el efectivo. */
  rendir(salidaId: string, entregado: number): Fallo {
    const s = get()
    const x = s.salidas.find((k) => k.id === salidaId)
    if (!x || x.rendidaEn) return 'Esa salida ya se rindió.'
    if (!cajaAbierta(s)) return SIN_CAJA
    const r = rendicionDe(x, s.cuentas)
    if (r.faltan) return 'Marca qué pasó con cada pedido.'
    const suyas = x.paradas.map((p) => ({ p, c: cuentaDe(s, p.id) }))
    if (suyas.some(({ p, c }) => p.resultado === 'entregado' && c && borradores(c).length)) return 'Un pedido tiene productos sin enviar a cocina. Quítalos o envíalos antes de rendir.'
    set((d) => {
      // Si la caja de la que salió se cerró en otro equipo, el dinero entra a la que está abierta.
      const caja = d.cajas.find((k) => k.id === x.cajaId && !k.cerradaEn) ?? cajaAbierta(d)!
      for (const p of x.paradas) {
        const c = cuentaDe(d, p.id)
        if (!c) continue
        if (p.resultado === 'entregado') {
          marcarEntregado(d, c)
          cobrarTodo(d, c, p.metodo ?? 'efectivo', caja.id, 'Delivery', x.id)
          cerrarEn(d, c)
        } else {
          const { salidaId: _, pago: __, ...resto } = c.reparto!
          c.reparto = { ...resto, intentos: (resto.intentos ?? 0) + 1 }
        }
      }
      Object.assign(d.salidas.find((k) => k.id === salidaId)!, { cajaId: caja.id, rendidaEn: ahoraIso(), rendidaPor: d.usuarioId!, pago: r.pago, debe: r.debe, entregado: r.debe < 0 ? r.debe : entregado })
    })
  },

  /** Retiro, habitación o app: se lo llevaron. Se cierra si no queda nada por cobrar. */
  entregarPedido(id: string): Fallo {
    const s = get()
    const c = cuentaDe(s, id)
    if (!c || faseDe(c, s.comandas) !== 'listo') return 'El pedido todavía no está listo.'
    const caja = cajaAbierta(s)
    if (c.app && !caja) return SIN_CAJA
    if (c.canal === 'retiro' && saldoCuenta(c) > 0) return 'Falta cobrar el pedido.'
    set((d) => {
      const x = cuentaDe(d, id)!
      marcarEntregado(d, x)
      if (x.app) cobrarTodo(d, x, 'app', caja!.id, x.app.nombre)
      if (saldoCuenta(x) <= 0) cerrarEn(d, x)
    })
  },
  anularPedido(id: string, motivo: string, autId: string): Fallo {
    const s = get()
    const c = cuentaDe(s, id)
    if (!autorizacionValida(s, autId, 'aut_anular')) return 'Autorización no válida.'
    if (!c || c.estado === 'cerrada') return 'El pedido ya está cerrado.'
    if (c.pagos.length) return 'El pedido ya está pagado: no se puede anular aquí.'
    if (c.reparto?.salidaId) return 'Va en camino: primero márcalo como no entregado al rendir.'
    set((d) => {
      usarAutorizacion(d, autId)
      const x = cuentaDe(d, id)!
      x.lineas = x.lineas.filter((l) => l.estado !== 'borrador')
      const raices = new globalThis.Set(x.lineas.map(raizDe))
      for (const l of x.lineas) if (l.estado === 'comandada') { l.estado = 'anulada'; l.motivoAnulacion = motivo }
      for (const k of d.comandas) if (k.cuentaId === id) for (const i of k.items) if (raices.has(i.lineaId)) i.estado = 'anulado'
      delete x.app
      cerrarEn(d, x)
    })
  },

  /** Una venta hecha en una app. Sin productos se anota solo el total y queda cerrada. */
  registrarApp(app: VentaApp, conProductos: boolean, cliente?: string): { id: string } | { error: string } {
    const s = get()
    const caja = cajaAbierta(s)
    if (!caja) return { error: SIN_CAJA }
    if (!(app.total > 0)) return { error: 'Escribe el total que cobró la app.' }
    if (app.comision < 0 || app.comision > app.total) return { error: 'La comisión no puede superar el total.' }
    const repetida = app.codigo && s.cuentas.some((c) => c.app?.id === app.id && c.app.codigo === app.codigo && c.estado !== 'anulada')
    if (repetida) return { error: `El pedido ${app.codigo} de ${app.nombre} ya está registrado.` }
    const id = get0(get).crearPedido('app', cliente ? { nombre: cliente } : undefined, { app, reparto: { envio: 0 } })
    if (!conProductos) {
      set((d) => cobrarTodo(d, cuentaDe(d, id)!, 'app', caja.id, app.nombre))
      set((d) => { const c = cuentaDe(d, id)!; marcarEntregado(d, c); cerrarEn(d, c) })
    }
    return { id }
  },

  /** Agrega lo mismo de la última vez, a precio de hoy. Devuelve lo que ya no se puede pedir igual. */
  repetirPedido(id: string, lineas: FichaCliente['ultimo']['lineas']): string[] {
    const faltan: string[] = []
    set((s) => {
      const c = cuentaDe(s, id)
      if (!c) return
      for (const l of lineas) {
        const p = s.productos.find((x) => x.id === l.productoId)
        if (!p?.activo || p.agotadoManual || (!c.app && fueraDeHorario(p, new Date()))) { faltan.push(l.nombre); continue }
        const mods = l.mods.flatMap((m) => { const o = p.pasos.find((x) => x.id === m.pasoId)?.opciones.find((x) => x.id === m.opcionId); return o ? [{ ...m, nombre: o.nombre, precio: o.precio }] : [] })
        if (mods.length !== l.mods.length) { faltan.push(l.nombre); continue }
        c.lineas.push(crearLinea(p, { comensalId: null, cantidad: l.cantidad, mods, nota: l.nota }, s.promociones, new Date()))
      }
      aplicar2x1(c.lineas)
    })
    return faltan
  },
  /** Sin servidor, los pedidos de este equipo son todo el historial. */
  olvidarCliente(clave: string): Fallo {
    const suyas = get().cuentas.filter((c) => c.cliente?.clave === clave)
    if (suyas.some((c) => c.estado !== 'cerrada' && c.estado !== 'anulada')) return 'Tiene un pedido en curso. Bórralo cuando se cierre.'
    const ids = suyas.map((c) => c.id)
    set((s) => {
      s.cuentas = s.cuentas.map((c) => (ids.includes(c.id) ? olvidar(c) : c))
      s.comandas = s.comandas.map((k) => (ids.includes(k.cuentaId) ? olvidarComanda(k) : k))
    })
  },
})
/** crearPedido vive en otra parte de la misma tienda. */
const get0 = (get: Get) => get() as unknown as { crearPedido: (canal: 'app', cliente?: Cliente, extra?: Pick<Cuenta, 'reparto' | 'app'>) => string }

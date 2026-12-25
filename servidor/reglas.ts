import { raizDe, saldoCuenta } from '../src/domain/cuenta'
import type { Autorizacion, Compra, Cuenta, Linea, Pago, Permiso, PermisoAutorizacion } from '../src/domain/types'
import type { Cambio, Movimiento } from '../src/domain/movimientos'

/**
 * Lo que la app ya impide en pantalla, exigido otra vez aquí: un equipo aprobado pero alterado no puede cobrar, descontar,
 * anular ni borrar ventas sin el permiso o la aprobación que corresponde.
 */

/** El motivo se le muestra a la persona; el movimiento completo se deshace. */
export class Rechazo extends Error {}

type Objeto = Record<string, any>
export interface Contexto {
  yo: string
  puede: (...p: Permiso[]) => boolean
  leer: (t: string, id: string) => { datos: Objeto; borrado: boolean } | undefined
  /** ¿Aprobaron hace poco a esta persona la edición del plano? */
  editaPlano: () => boolean
}
const SIN_PERMISO = 'Quien hizo el cambio no tiene permiso para eso.'
const YA_ENVIADO = 'Otra persona ya había enviado, anulado o quitado ese producto.'
const FIJOS = ['precioLista', 'precioUnit', 'nombre', 'productoId', 'mods', 'promo']
const POR_TABLA: Partial<Record<string, Permiso[]>> = {
  config: ['configurar'], estaciones: ['configurar'], categorias: ['carta', 'configurar'], productos: ['carta', 'configurar'], promociones: ['promos', 'carta', 'configurar'],
  reservas: ['reservas', 'mesas'], compras: ['inventario', 'configurar'], cajas: ['caja'], cierres: ['caja'], cuentas: ['mesas', 'venta_rapida', 'pedidos', 'cobrar', 'configurar'],
  comandas: ['mesas', 'venta_rapida', 'pedidos', 'cobrar', 'produccion', 'configurar'],
}

/** Todo lo que no puede cambiar al repartir un producto entre personas: unidades, precio, rebajas e insumos. */
function huella(lineas: Linea[], raiz: string): string {
  const ls = lineas.filter((l) => raizDe(l) === raiz && l.estado === 'comandada')
  if (ls.some((l) => !(Number.isInteger(l.cantidad) && l.cantidad > 0 && l.descuento >= 0 && l.descuentoPromo >= 0 && (l.descuentoCuenta ?? 0) >= 0))) return 'no válido'
  const suma = (f: (l: Linea) => number) => ls.reduce((a, l) => a + f(l), 0)
  const insumos: Record<string, number> = {}
  for (const i of ls.flatMap((l) => l.insumos)) insumos[`${i.insumoId}|${i.bodegaId}`] = (insumos[`${i.insumoId}|${i.bodegaId}`] ?? 0) + i.cantidad
  const iguales = new Set(ls.map((l) => JSON.stringify([l.productoId, l.nombre, l.precioLista, l.precioUnit, l.mods, l.promo ?? null, l.nota ?? null, !!l.consumoPersonal])))
  return JSON.stringify([
    [...iguales], suma((l) => l.cantidad), suma((l) => l.descuento), suma((l) => l.descuentoPromo), suma((l) => l.descuentoCuenta ?? 0),
    Object.entries(insumos).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, n]) => [k, n.toFixed(4)]),
  ])
}

/** Se llama antes de aplicar, con los datos como están. Devuelve lo que hay que revisar cuando ya se aplicó. */
export function revisar(m: Movimiento, x: Contexto): () => void {
  const exigir = (vale: boolean, motivo = SIN_PERMISO) => { if (!vale) throw new Rechazo(motivo) }
  const campo = (c: Cambio) => (typeof c.ruta?.[0] === 'string' ? c.ruta[0] : undefined)
  const idEn = (c: Cambio) => (c.ruta?.[1] as { id?: string } | undefined)?.id
  const usa = new Set<PermisoAutorizacion>()
  for (const c of m.cambios) {
    if (c.t !== 'autorizaciones' || campo(c) !== 'usada') continue
    const a = x.leer(c.t, c.id)?.datos as Autorizacion | undefined
    exigir(!!a && c.op === 'poner' && c.v === true && a.solicitaId === x.yo && a.resultado === 'aprobada', 'Esa aprobación no es válida.')
    exigir(!a!.usada, 'Esa aprobación ya se usó.')
    usa.add(a!.permiso)
  }
  const aprobado = (motivo: string, ...p: PermisoAutorizacion[]) => exigir(p.some((k) => usa.has(k)), motivo)

  // Al juntar cuentas, lo que se mueve tiene que venir tal cual de una cuenta que desaparece en este mismo movimiento.
  const bajas = m.cambios.filter((c) => c.t === 'cuentas' && c.op === 'baja' && !c.ruta?.length).map((c) => x.leer('cuentas', c.id)).filter((f) => f && !f.borrado).map((f) => f!.datos as Cuenta)
  const altas = (k: string) => new Set(m.cambios.filter((c) => c.t === 'cuentas' && c.op === 'alta' && campo(c) === k).map(idEn))
  if (bajas.length) {
    const [lineas, pagos] = [altas('lineas'), altas('pagos')]
    exigir(bajas.every((c) => c.lineas.every((l) => l.estado === 'borrador' || lineas.has(l.id)) && c.pagos.every((p) => pagos.has(p.id))), 'Esa cuenta tiene consumos o pagos que no se pueden borrar.')
  }
  const movida = <T extends { id: string }>(k: 'lineas' | 'pagos', v: T, protegidos: string[]) => {
    const o = bajas.flatMap((c) => c[k] as unknown as T[]).find((l) => l.id === v.id)
    return !!o && protegidos.every((p) => JSON.stringify((o as Objeto)[p]) === JSON.stringify((v as Objeto)[p]))
  }
  const surte = m.cambios.some((c) => c.t === 'comandas' && c.op === 'alta' && !c.ruta?.length) || usa.has('aut_anular')
  const cierran = new Set<string>()
  // Mover parte de lo ya enviado a otra persona: se permite si al terminar hay exactamente lo mismo que antes.
  const repartos = new Map<string, { cuenta: string; raiz: string; antes: string }>()
  if (!usa.has('aut_anular'))
    for (const c of m.cambios) {
      const l = c.v as Linea | undefined
      if (c.t !== 'cuentas' || campo(c) !== 'lineas' || c.op !== 'alta' || c.ruta!.length !== 2 || l?.estado !== 'comandada' || !l.separadaDe) continue
      if (movida('lineas', l, ['estado', 'cantidad', 'separadaDe'])) continue
      const previas = x.leer('cuentas', c.id)?.datos.lineas as Linea[] | undefined
      repartos.set(`${c.id}|${l.separadaDe}`, { cuenta: c.id, raiz: l.separadaDe, antes: huella(previas ?? [], l.separadaDe) })
    }
  const enReparto = (cuenta: string, l?: Linea) => !!l && l.estado === 'comandada' && repartos.has(`${cuenta}|${raizDe(l)}`)

  for (const c of m.cambios) {
    const [k, entera] = [campo(c), !c.ruta?.length]
    const permisos = POR_TABLA[c.t]
    if (permisos) exigir(x.puede(...permisos))
    if (c.t === 'insumos') exigir(c.op === 'sumar' ? surte || x.puede('inventario', 'configurar') : x.puede('inventario', 'configurar'))
    if (c.t === 'compras') {
      if (entera) {
        exigir(c.op === 'alta', 'Una compra no se puede borrar.')
        const v = c.v as Compra
        exigir(Array.isArray(v.lineas) && v.lineas.every((l) => [l.facturado, l.recibido, l.precio].every((n) => Number.isFinite(n) && n >= 0) && l.factor > 0 && l.rendimiento > 0 && l.rendimiento <= 100), 'La compra no es válida.')
        // Dos equipos ingresando la misma factura: la segunda no puede volver a sumar el stock.
        exigir(!m.cambios.some((o) => o.t === 'insumos' && o.op === 'sumar') || !x.leer(c.t, c.id), 'Esa compra ya estaba ingresada.')
      } else exigir(k === 'reclamo' || k === 'agotadas', 'Una compra ingresada no se puede modificar.')
    }
    if (c.t === 'movimientos_stock') exigir(entera && c.op === 'alta', 'El historial de stock no se puede modificar.')
    if ((c.t === 'mesas' && k !== 'unidaA' && k !== 'unionTemporal') || c.t === 'zonas') exigir(x.editaPlano(), 'Editar el plano necesita una aprobación.')
    if (c.t === 'turnos') exigir((entera && c.op === 'alta' ? (c.v as Objeto).usuarioId : x.leer(c.t, c.id)?.datos.usuarioId ?? x.yo) === x.yo && c.op !== 'baja')
    if (c.t === 'autorizaciones' && k === 'revisadaPor') exigir(x.puede('auditoria') && c.v === x.yo)
    if (c.t === 'cierres') {
      const v = c.v as Objeto
      exigir(entera && c.op === 'alta' && !x.leer(c.t, c.id), 'Un reporte de cierre no se puede modificar.')
      exigir(v.usuarioId === x.yo && Array.isArray(v.arqueos) && m.cambios.some((o) => o.t === 'cajas' && o.op === 'poner' && campo(o) === 'cerradaEn'), 'El reporte solo se crea al cerrar una caja.')
    }
    if (c.t === 'cajas') {
      if (['cerradaEn', 'cerradaPor', 'contado', 'esperado'].includes(k!)) exigir(!x.leer(c.t, c.id)?.datos.cerradaEn, 'Esa caja ya la habían cerrado.')
      exigir(c.op !== 'baja' && (entera || ['movimientos', 'cerradaEn', 'cerradaPor', 'contado', 'esperado'].includes(k!)), 'Una caja no se puede modificar así.')
      if (entera) exigir(!(c.v as Objeto).movimientos?.length, 'Una caja no se puede modificar así.')
      if (k === 'movimientos') {
        const v = c.v as Objeto
        exigir(c.op === 'alta' && c.ruta!.length === 2 && v.monto > 0 && v.usuarioId === x.yo, 'Un movimiento de caja no se puede modificar.')
        if (v.tipo !== 'ingreso') aprobado('El retiro necesita una aprobación.', 'aut_retiro')
      }
    }
    if (c.t === 'comandas') {
      exigir(!(entera && c.op === 'baja'), 'Una comanda no se puede borrar.')
      const v = c.v as Objeto
      if (k === 'items' && (c.op === 'baja' || (c.op === 'poner' && c.ruta![2] === 'estado' && v as unknown === 'anulado') || (c.op === 'alta' && v?.estado === 'anulado') || c.ruta![2] === 'cantidad'))
        aprobado('Anular necesita una aprobación.', 'aut_anular')
    }
    if (c.t !== 'cuentas') continue

    if (entera) {
      if (c.op !== 'alta') continue
      const v = c.v as Cuenta
      exigir(v.estado === 'abierta' && Array.isArray(v.lineas) && !v.lineas.length && Array.isArray(v.pagos) && !v.pagos.length && Array.isArray(v.comensales), 'Una cuenta nueva parte vacía.')
      continue
    }
    const previa = x.leer('cuentas', c.id)
    if (!previa || previa.borrado) continue
    if (k === 'pagos') {
      const p = c.v as Pago
      exigir(c.op === 'alta' && c.ruta!.length === 2, 'Un pago no se puede modificar.')
      if (movida('pagos', p, ['monto', 'metodo', 'usuarioId', 'cajaId'])) continue
      exigir(x.puede('cobrar'))
      exigir(p.monto > 0 && p.propina >= 0 && Number.isFinite(p.monto + p.propina) && Math.abs(p.redondeo ?? 0) <= 10 && p.usuarioId === x.yo, 'El pago no es válido.')
    }
    if (k === 'consumoPersonalDe') aprobado('El consumo de personal necesita una aprobación.', 'aut_consumo_personal')
    if (k === 'estado' && (c.v === 'cerrada' || c.v === 'anulada')) cierran.add(c.id)
    if (k !== 'lineas') continue

    const previaLinea = (previa.datos.lineas as Linea[]).find((l) => l.id === idEn(c))
    if (c.ruta!.length < 3) {
      if (c.op === 'baja') exigir(!previaLinea || previaLinea.estado === 'borrador', YA_ENVIADO)
      else {
        exigir(c.op === 'alta', 'El cambio no es válido.')
        const l = c.v as Linea
        if (movida('lineas', l, ['estado', 'cantidad', 'descuento', 'descuentoPromo', 'consumoPersonal', 'precioUnit'])) continue
        if (enReparto(c.id, l)) continue
        exigir(l.cantidad > 0 && l.precioUnit >= 0 && l.descuento >= 0 && l.descuentoPromo >= 0, 'El producto no es válido.')
        if (l.estado !== 'borrador') aprobado('Anular necesita una aprobación.', 'aut_anular')
        if (l.descuento && !usa.has('aut_anular')) aprobado('El descuento necesita una aprobación.', 'aut_descuento')
        if (l.consumoPersonal && !usa.has('aut_anular')) aprobado('El consumo de personal necesita una aprobación.', 'aut_consumo_personal')
      }
      continue
    }
    const que = c.ruta![2] as string
    if (c.op === 'poner' && ['cantidad', 'descuento', 'descuentoPromo', 'descuentoCuenta', 'insumos'].includes(que) && enReparto(c.id, previaLinea)) continue
    exigir(que !== 'separadaDe', 'El cambio no es válido.')
    if (que === 'costoUnit') exigir(!previaLinea || previaLinea.estado === 'borrador', YA_ENVIADO)
    exigir(!FIJOS.includes(que), 'El precio de un pedido no se puede cambiar.')
    if (['descuento', 'motivoDescuento', 'descuentoCuenta', 'motivoCuenta'].includes(que)) aprobado('El descuento necesita una aprobación.', 'aut_descuento', 'aut_anular')
    if (que === 'consumoPersonal') aprobado('El consumo de personal necesita una aprobación.', 'aut_consumo_personal')
    if (que === 'estado' && c.v === 'anulada') aprobado('Anular necesita una aprobación.', 'aut_anular')
    if (que === 'estado') exigir(c.v === 'anulada' || c.v === 'comandada', 'El cambio no es válido.')
    if (['cantidad', 'descuentoPromo', 'insumos'].includes(que) && previaLinea && previaLinea.estado !== 'borrador' && !usa.has('aut_anular')) throw new Rechazo(YA_ENVIADO)
  }
  return () => {
    for (const r of repartos.values())
      exigir(huella((x.leer('cuentas', r.cuenta)?.datos.lineas ?? []) as Linea[], r.raiz) === r.antes, 'Otra persona ya había movido o anulado parte de ese producto.')
    for (const id of cierran) {
      const f = x.leer('cuentas', id)
      if (!f || f.borrado) continue
      const c = f.datos as Cuenta
      if (c.estado === 'cerrada') exigir(saldoCuenta(c) <= 0, 'Todavía queda saldo por pagar: la cuenta sigue abierta.')
      if (c.estado === 'anulada') exigir(!c.lineas.length && !c.pagos.length, 'La cuenta tiene consumos: no se puede anular completa.')
    }
  }
}

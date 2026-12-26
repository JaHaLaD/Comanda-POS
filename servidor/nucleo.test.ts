// @vitest-environment node
/** Varios equipos reales (el store de la app) contra Comanda Servidor. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cargaInicial } from '../src/domain/movimientos'
import { totalCuenta } from '../src/domain/cuenta'
import { jornadaDe } from '../src/domain/tiempo'
import { sinVentas } from '../src/store/sinc'
import type { Datos } from '../src/domain/types'
import { abrirLocal, type Equipo, type Local } from './nucleo'

type Tienda = typeof import('../src/store')['useStore']
type R = Exclude<ReturnType<Local['sincronizar']>, { error: string }>
let local: Local
let EA: Equipo, EB: Equipo
const deQuien = new Map<Tienda, Equipo>()
const enviar = (e: Equipo, ms: unknown, cursor: number): R => {
  const r = local.sincronizar(e, JSON.parse(JSON.stringify({ p_movimientos: ms, p_cursor: cursor })))
  if ('error' in r) throw new Error(r.error)
  return JSON.parse(JSON.stringify(r)) as R
}
function aprobar(nombre: string): Equipo {
  const r = local.aprobar(local.nuevoCodigo().codigo, nombre)
  if ('error' in r) throw new Error(r.error)
  return local.equipoDe(r.llave) as Equipo
}

async function equipo(e: Equipo): Promise<Tienda> {
  vi.resetModules()
  const memoria = new Map<string, string>()
  const caja = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v), removeItem: (k: string) => void memoria.delete(k) }
  vi.stubGlobal('localStorage', caja)
  vi.stubGlobal('sessionStorage', caja)
  const { useStore } = await import('../src/store')
  useStore.getState().cambiarPerfilPrueba('#01')
  deQuien.set(useStore, e)
  return useStore
}
/** «pierde» simula que el servidor aplicó el envío pero la respuesta nunca llegó. */
function sinc(t: Tienda, pierde = false): R['rechazos'] {
  const s = () => t.getState()
  const rechazos: R['rechazos'] = []
  for (;;) {
    const r = enviar(deQuien.get(t)!, s().sinc.cola.slice(0, 100), s().sinc.cursor)
    if (pierde) return []
    rechazos.push(...r.rechazos)
    s().sincRecibir(r.filas, r.vistos, r.cursor, [])
    if (!r.mas && !s().sinc.cola.length) return rechazos
  }
}
const COMPARTIDO: (keyof Datos)[] = ['config', 'turnos', 'autorizaciones', 'estaciones', 'insumos', 'categorias', 'productos', 'promociones', 'zonas', 'mesas', 'reservas', 'cuentas', 'comandas', 'cajas', 'cierres', 'salidas', 'dias']
const foto = (t: Tienda) => JSON.parse(JSON.stringify(Object.fromEntries(COMPARTIDO.map((k) => {
  const x = t.getState()[k]
  // Se comparan sin orden; las listas, por id.
  return [k, Array.isArray(x) ? [...x].sort((a, b) => (a.id < b.id ? -1 : 1)) : x]
}))))
const iguales = (a: Tienda, b: Tienda) => expect(foto(a)).toEqual(foto(b))
const aut = (t: Tienda, permiso: 'aut_anular' | 'aut_descuento' | 'aut_editar_plano') => {
  const r = t.getState().autorizar({ permiso, detalle: 'x' }, '#01', '123456')
  if ('error' in r) throw new Error(r.error)
  return r.id
}
const abrir = (t: Tienda, mesa: string) => { const r = t.getState().abrirMesa(mesa, ['Ana', 'Beto']); if ('error' in r) throw new Error(r.error); return r.id }
const cuenta = (t: Tienda, id: string) => t.getState().cuentas.find((c) => c.id === id)!
const pedir = (t: Tienda, id: string, producto = 'Piscola', comensal = 0) => {
  const p = t.getState().productos.find((x) => x.nombre.startsWith(producto))!
  expect(t.getState().agregarProducto(id, p, { comensalId: cuenta(t, id).comensales[comensal].id })).toBeUndefined()
}
const pagar = (t: Tienda, id: string) => {
  const c = cuenta(t, id)
  const monto = c.lineas.filter((l) => l.estado === 'comandada').reduce((a, l) => a + l.precioUnit * l.cantidad - l.descuento - l.descuentoPromo, 0)
  return t.getState().registrarPago(id, { monto, propina: 0, metodo: 'debito', etiqueta: 'Todo' })
}

describe('sincronizar con el servidor del local', () => {
  let a: Tienda, b: Tienda
  beforeEach(async () => {
    local = abrirLocal(':memory:')
    EA = aprobar('A'); EB = aprobar('B')
    a = await equipo(EA)
    b = await equipo(EB)
    const { perfiles, usuarios } = a.getState()
    expect(local.crear_local(EA, { p_perfiles: perfiles, p_usuarios: usuarios, p_admin: '#01', p_pin: '739182', p_cambios: cargaInicial({ ...a.getState(), ...sinVentas(a.getState()), turnos: [] }).flat() })).toEqual({ ok: true })
    for (const e of [EA, EB]) expect(local.iniciar_turno(e, { p_usuario: '#01', p_pin: '739182' })).toHaveProperty('token')
    a.getState().sincActivar('bajar')
    sinc(a)
    b.getState().sincActivar('bajar')
    sinc(b)
    if (!a.getState().cajas.some((c) => !c.cerradaEn)) a.getState().abrirCaja(10_000)
    sinc(a); sinc(b)
  })

  it('el segundo equipo queda igual al primero, en el mismo orden', () => {
    iguales(a, b)
    for (const k of ['productos', 'mesas', 'estaciones', 'insumos'] as const) expect(b.getState()[k].map((x) => x.id)).toEqual(a.getState()[k].map((x) => x.id))
  })

  it('un servicio completo llega igual al otro equipo', () => {
    const id = abrir(a, 'm-1')
    pedir(a, id); pedir(a, id, 'Piscola', 1)
    a.getState().notaEstacion(id, a.getState().estaciones[0].id, 'Rápido')
    expect(a.getState().enviarComanda(id)).toBeUndefined()
    sinc(a); sinc(b); iguales(a, b)
    const k = b.getState().comandas.find((x) => x.cuentaId === id)!
    b.getState().marcarItems(k.items.map((i) => i.id), 'listo')
    b.getState().agregarComensal(id, 'Carla')
    pedir(b, id, 'Piscola', 2)
    b.getState().enviarComanda(id)
    sinc(b); sinc(a); iguales(a, b)
    a.getState().aplicarDescuento(id, { tipo: 'porcentaje', valor: 10, motivo: 'x' }, aut(a, 'aut_descuento'))
    a.getState().anularLinea(id, cuenta(a, id).lineas[0].id, 1, 'x', aut(a, 'aut_anular'))
    expect(pagar(a, id)).toBeUndefined()
    expect(a.getState().cerrarCuenta(id)).toBeUndefined()
    expect(sinc(a)).toEqual([]); sinc(b); iguales(a, b)
    expect(cuenta(b, id).estado).toBe('cerrada')
  })

  it('administrar carta, plano, reservas, caja y ajustes también viaja', () => {
    const s = a.getState
    s().configurar({ nombreLocal: "L'Ñandú", propinaPct: 12 })
    s().guardarEstacion(undefined, 'Parrilla')
    s().eliminarEstacion(s().estaciones[0].id, s().estaciones[1].id)
    s().alternarAgotado(s().productos[0].id)
    const p = s().productos[1]
    s().guardarProducto({ ...p, precio: 9990, pasos: [...p.pasos].reverse() })
    s().guardarCategoria({ nombre: 'Nueva' })
    s().eliminarPromo(s().promociones[0].id)
    s().abrirEdicionPlano(aut(a, 'aut_editar_plano'))
    s().moverMesa('m-1', 33, 44)
    expect(s().unirMesas(['m-1', 'm-2'])).toBeUndefined()
    s().guardarReserva({ nombre: 'Z', telefono: '1', personas: 2, fechaHora: new Date(Date.now() + 864e5).toISOString(), mesaIds: ['m-3'] })
    s().moverEfectivo('ingreso', 500, 'x'); s().moverEfectivo('ingreso', 700, 'y')
    s().configurar({ bodega: 'multi' })
    expect(sinc(a)).toEqual([]); sinc(b); iguales(a, b)
    s().configurar({ bodega: 'unica' })
    s().dividirMesas('m-1')
    s().cerrarCaja(1000)
    expect(sinc(a)).toEqual([]); sinc(b); iguales(a, b)
  })

  it('la hora en que un plato quedó listo y en que pidieron la cuenta llega al otro equipo', () => {
    const cuenta = abrir(a, 'm-1')
    pedir(a, cuenta)
    expect(a.getState().enviarComanda(cuenta)).toBeUndefined()
    sinc(a); sinc(b)
    const plato = () => a.getState().comandas.find((x) => x.cuentaId === cuenta)!.items[0]
    b.getState().marcarItems([plato().id], 'listo')
    b.getState().pedirCuenta(cuenta, true)
    expect(sinc(b)).toEqual([])
    sinc(a); iguales(a, b)
    expect(plato().listoEn).toBeTruthy()
    expect(a.getState().cuentas.find((c) => c.id === cuenta)!.cuentaPedidaEn).toBeTruthy()
    expect(local.avisosDe(EB.id).usuario).toBeTruthy()
    b.getState().marcarItems([plato().id], 'preparando')
    b.getState().pedirCuenta(cuenta, false)
    expect(sinc(b)).toEqual([])
    sinc(a); iguales(a, b)
    expect(plato().listoEn).toBeUndefined()
  })

  it('repetir un envío sin respuesta no duplica nada', () => {
    const insumos = a.getState().insumos
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id); pagar(a, id)
    const cola = a.getState().sinc.cola.length
    sinc(a, true); sinc(a, true)
    expect(a.getState().sinc.cola).toHaveLength(cola)
    sinc(a); sinc(b); iguales(a, b)
    expect(cuenta(b, id).pagos).toHaveLength(1)
    const gasto = (t: Tienda) => t.getState().insumos.map((i, n) => i.stock.central - insumos[n].stock.central).filter(Boolean)
    expect(gasto(b).length).toBeGreaterThan(0)
    expect(gasto(b)).toEqual(gasto(a))
  })

  it('sin internet, dos equipos venden a la vez y el stock descuenta las dos ventas', () => {
    const [x, y] = [abrir(a, 'm-1'), abrir(b, 'm-2')]
    const p = a.getState().productos.find((k) => k.nombre.startsWith('Piscola'))!.componentes.flatMap((c) => c.receta)[0]
    const stock = (t: Tienda) => t.getState().insumos.find((i) => i.id === p.insumoId)!.stock.central
    const antes = stock(a)
    pedir(a, x); a.getState().enviarComanda(x)
    pedir(b, y); b.getState().enviarComanda(y)
    sinc(b)
    // Lo recibido no pisa lo que este equipo aún no envía.
    const r = enviar(EA, [], a.getState().sinc.cursor)
    a.getState().sincRecibir(r.filas, [], r.cursor, [])
    expect(stock(a)).toBeCloseTo(antes - 2 * p.cantidad, 5)
    sinc(a); sinc(b); iguales(a, b)
    expect(stock(b)).toBeCloseTo(antes - 2 * p.cantidad, 5)
    const folios = b.getState().cuentas.map((c) => c.folio)
    expect(new Set(folios).size).toBe(folios.length)
    const numeros = b.getState().comandas.map((c) => c.numero)
    expect(new Set(numeros).size).toBe(numeros.length)
  })

  it('la misma mesa abierta en dos equipos conserva las dos cuentas y se pueden juntar', () => {
    const [x, y] = [abrir(a, 'm-1'), abrir(b, 'm-1')]
    pedir(a, x); a.getState().enviarComanda(x); pedir(b, y); b.getState().enviarComanda(y)
    sinc(a); sinc(b); sinc(a); iguales(a, b)
    expect(a.getState().cuentas.filter((c) => c.mesaId === 'm-1')).toHaveLength(2)
    // Mientras se juntan, el otro equipo pide en la cuenta que desaparece: se avisa, no se pierde en silencio.
    a.getState().juntarCuentas('m-1')
    const queda = a.getState().cuentas.find((c) => c.mesaId === 'm-1')!.id
    const fuera = queda === x ? y : x
    pedir(b, fuera); b.getState().enviarComanda(fuera)
    sinc(a)
    const r = sinc(b)
    expect(r.length).toBeGreaterThan(0)
    expect(r[0].motivo).toMatch(/juntó/)
    sinc(a); iguales(a, b)
    expect(cuenta(b, queda).lineas).toHaveLength(2)
  })

  it('dos pagos sin internet se conservan los dos', () => {
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id); sinc(a); sinc(b)
    expect(pagar(a, id)).toBeUndefined(); expect(pagar(b, id)).toBeUndefined()
    sinc(a); expect(sinc(b)).toEqual([]); sinc(a); iguales(a, b)
    expect(cuenta(a, id).pagos).toHaveLength(2)
  })

  it('enviar o anular dos veces lo mismo vale una', () => {
    const id = abrir(a, 'm-1'); pedir(a, id); sinc(a); sinc(b)
    a.getState().enviarComanda(id); b.getState().enviarComanda(id)
    sinc(a)
    expect(sinc(b)[0].motivo).toMatch(/ya había/)
    sinc(a); iguales(a, b)
    expect(b.getState().comandas.filter((k) => k.cuentaId === id)).toHaveLength(1)
    const l = cuenta(a, id).lineas[0].id
    a.getState().anularLinea(id, l, 1, 'x', aut(a, 'aut_anular')); b.getState().anularLinea(id, l, 1, 'x', aut(b, 'aut_anular'))
    sinc(a); expect(sinc(b)).toHaveLength(1); sinc(a); iguales(a, b)
  })

  it('un pedido que llega con la cuenta cerrada la reabre, y no se cierra con pedidos sin ver', () => {
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id); sinc(a); sinc(b)
    pagar(a, id); a.getState().cerrarCuenta(id)
    pedir(b, id, 'Piscola', 1); b.getState().enviarComanda(id)
    sinc(a); sinc(b); sinc(a); iguales(a, b)
    expect(cuenta(a, id).estado).toBe('abierta')
    expect(cuenta(a, id).pagos).toHaveLength(1)

    const z = abrir(a, 'm-2'); pedir(a, z); a.getState().enviarComanda(z); sinc(a); sinc(b)
    pagar(a, z); a.getState().cerrarCuenta(z)
    pedir(b, z, 'Piscola', 1); b.getState().enviarComanda(z)
    sinc(b)
    expect(sinc(a)[0].motivo).toMatch(/sigue abierta/)
    sinc(b); iguales(a, b)
    expect(cuenta(a, z).estado).toBe('abierta')
    expect(cuenta(a, z).pagos).toHaveLength(1)
  })

  it('100% Local anota sin mezclar, y la descarga completa conserva lo pendiente', () => {
    a.getState().sincSoloLocal(true)
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id)
    expect(a.getState().sinc.cola.length).toBeGreaterThan(2)
    b.getState().configurar({ nombreLocal: 'Otro' }); sinc(b)
    a.getState().sincSoloLocal(false)
    a.getState().sincDescargarTodo()
    expect(cuenta(a, id).lineas).toHaveLength(1)
    sinc(a); sinc(b); iguales(a, b)
    expect(a.getState().config.nombreLocal).toBe('Otro')
  })

  it('el servidor exige permisos y marca lo aprobado sin conexión', () => {
    const { token } = local.iniciar_turno(EA, { p_usuario: '#01', p_pin: '739182' }) as { token: string }
    const u = a.getState().usuarios.find((x) => x.id === '#04')!
    expect(local.guardar_usuario(EA, { p_token: token, p_usuario: u, p_pin: '482915' })).toEqual({ id: '#04' })
    const mov = (usuarioId: string, cambios: object[]) => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId, cambios }], 1e12).rechazos[0]?.motivo
    // Este equipo no puede firmar por alguien que nunca escribió su PIN en él.
    expect(mov('#04', [{ t: 'reservas', id: 'q', op: 'alta', v: {} }])).toMatch(/nunca ha entrado/)
    expect(local.iniciar_turno(EA, { p_usuario: '#04', p_pin: '482915' })).toHaveProperty('token')
    expect(mov('#04', [{ t: 'config', id: 'config', op: 'poner', ruta: ['propinaPct'], v: 0 }])).toMatch(/permiso/)
    expect(mov('#04', [{ t: 'productos', id: a.getState().productos[0].id, op: 'poner', ruta: ['precio'], v: 1 }])).toMatch(/permiso/)
    expect(mov('#04', [{ t: 'insumos', id: a.getState().insumos[0].id, op: 'baja' }])).toMatch(/permiso/)
    expect(mov('#01', [{ t: 'usuarios', id: '#04', op: 'poner', ruta: ['perfilId'], v: 'admin' }])).toMatch(/no es válido/)
    expect(mov('#01', [{ t: 'reservas', id: 'q', op: 'poner', ruta: ['__proto__', 'x'], v: 1 }])).toMatch(/no es válido/)
    // Aprobar a nombre de alguien sin permiso, o que nunca estuvo en el equipo, no vale.
    const aut = (apruebaId: string) => ({ t: 'autorizaciones', id: `z${apruebaId}`, op: 'alta', v: { permiso: 'aut_anular', apruebaId, solicitaId: '#04', resultado: 'aprobada', usada: false, revisadaPor: '#01' } })
    expect(mov('#04', [aut('#04')])).toMatch(/no es válida/)
    expect(mov('#04', [aut('#02')])).toMatch(/no es válida/)
    expect(mov('#04', [aut('#01')])).toBeUndefined()
    const z = enviar(EB, [], 0).filas.find((f) => f.id === 'z#01')!.datos as Record<string, unknown>
    expect(z.sinConexion).toBe(true)
    expect(z).not.toHaveProperty('revisadaPor')
    expect(mov('#04', [{ t: 'autorizaciones', id: 'z#01', op: 'quitar', ruta: ['sinConexion'] }])).toMatch(/no se puede/)
    expect(mov('#04', [{ t: 'autorizaciones', id: 'z#01', op: 'baja' }])).toMatch(/no se puede/)
    // A medias, nunca: si una parte falla, la otra no queda.
    expect(mov('#04', [{ t: 'reservas', id: 'q', op: 'alta', v: {} }, { t: 'config', id: 'config', op: 'quitar', ruta: ['tipo'] }])).toMatch(/permiso/)
    expect(enviar(EB, [], 0).filas.some((f) => f.id === 'q')).toBe(false)
  })

  it('un garzón une mesas sin editar el plano, y el otro equipo lo ve con los mismos colores', () => {
    const r = a.getState().abrirMesa('m-8', ['x', 'y', 'z'], undefined, { 'm-4': 1 }) as { id: string }
    expect(sinc(a)).toEqual([]); sinc(b)
    expect(cuenta(b, r.id).prestamos).toEqual(cuenta(a, r.id).prestamos)
    expect(cuenta(b, r.id).comensales.map((c) => c.color)).toEqual(cuenta(a, r.id).comensales.map((c) => c.color))
    expect(b.getState().sumarMesas(r.id, { 'm-4': 1 })).toBeUndefined()
    b.getState().devolverMesa(r.id, 'm-4')
    expect([...sinc(b), ...sinc(a)]).toEqual([])
    expect(cuenta(a, r.id).prestamos).toEqual([])
  })

  it('mover una unidad ya enviada llega al otro equipo; dos a la vez no duplican y no se puede inventar', () => {
    const id = abrir(a, 'm-7'); pedir(a, id); pedir(a, id); pedir(a, id); a.getState().enviarComanda(id); sinc(a); sinc(b)
    const l = cuenta(a, id).lineas[0]
    expect(l.cantidad).toBe(3)
    const g = cuenta(a, id).comensales
    const destino = l.comensalId === null ? g[0].id : null
    expect(a.getState().moverLinea(id, l.id, destino, 1)).toBeUndefined()
    expect(b.getState().moverLinea(id, l.id, destino, 2)).toBeUndefined()
    expect(sinc(a)).toEqual([])
    expect(sinc(b)).toHaveLength(1)
    sinc(a)
    for (const t of [a, b]) expect(cuenta(t, id).lineas.map((x) => x.cantidad).sort()).toEqual([1, 2])
    const falso = { ...cuenta(a, id).lineas[0], id: 'falsa', cantidad: 1, separadaDe: l.id }
    const mov = (...cambios: object[]) => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId: '#01', cambios }], 1e12).rechazos[0]?.motivo
    const alta = (v: object) => ({ t: 'cuentas', id, op: 'alta', ruta: ['lineas', { id: 'falsa' }], v })
    const pon = (campo: string, v: unknown) => ({ t: 'cuentas', id, op: 'poner', ruta: ['lineas', { id: l.id }, campo], v })
    expect(mov(alta(falso))).toMatch(/movido o anulado/)
    expect(mov(alta({ ...falso, precioUnit: 1 }), pon('cantidad', 1))).toMatch(/movido o anulado/)
    expect(mov(alta({ ...falso, descuento: 500 }), pon('cantidad', 1))).toMatch(/movido o anulado/)
    expect(mov(alta({ ...falso, cantidad: -1 }), pon('cantidad', 3))).toMatch(/movido o anulado/)
    expect(mov(pon('cantidad', 1))).toMatch(/ya había/)
  })

  it('la misma factura ingresada en dos equipos sin conexión suma una sola vez', () => {
    const compra = { documento: 'factura' as const, numero: '9', proveedor: 'Feria', emitida: '2026-01-10', origen: 'manual' as const, bodegaId: 'central', avisos: [], lineas: [{ id: 'x', descripcion: 'Palta', insumoId: 'palta', factor: 1000, unidad: 'kg', facturado: 8, recibido: 6, precio: 3500, revisada: true }] }
    const hay = () => a.getState().insumos.find((i) => i.id === 'palta')!.stock.central
    const antes = hay()
    expect(a.getState().confirmarCompra(compra)).toBeUndefined()
    expect(b.getState().confirmarCompra(compra)).toBeUndefined()
    expect(sinc(a)).toEqual([])
    expect(sinc(b)).toHaveLength(1)
    sinc(a); sinc(b)
    expect(hay()).toBe(antes + 3900)
    iguales(a, b)
    b.getState().resolverReclamo(b.getState().compras[0].id)
    expect(sinc(b)).toEqual([])
    sinc(a)
    expect(a.getState().compras[0].reclamo).toBeTruthy()
    // Ni borrar ni retocar una compra ya ingresada, ni comprar sin permiso.
    const c = a.getState().compras[0]
    local.guardar_usuario(EA, { p_token: (local.iniciar_turno(EA, { p_usuario: '#01', p_pin: '739182' }) as { token: string }).token, p_usuario: a.getState().usuarios.find((x) => x.id === '#04')!, p_pin: '482915' })
    local.iniciar_turno(EA, { p_usuario: '#04', p_pin: '482915' })
    const falso = (cambios: object[], usuarioId = '#01') => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId, cambios }], 1e12).rechazos.map((r) => r.motivo)
    expect(falso([{ op: 'baja', t: 'compras', id: c.id }])).toEqual(['Una compra no se puede borrar.'])
    expect(falso([{ op: 'poner', t: 'compras', id: c.id, ruta: ['proveedor'], v: 'Otro' }])).toEqual(['Una compra ingresada no se puede modificar.'])
    expect(falso([{ op: 'alta', t: 'compras', id: 'z', v: { ...c, id: 'z' } }], '#04')).toEqual([expect.stringMatching(/permiso/)])
  })

  it('el reporte de cierre viaja y nadie lo puede cambiar ni volver a emitir', () => {
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id); pagar(a, id); a.getState().cerrarCuenta(id)
    sinc(a); sinc(b)
    // Los dos cierran la misma caja sin verse: vale el primero, con su reporte.
    a.getState().cerrarCaja(10_000); b.getState().cerrarCaja(1)
    expect(sinc(a)).toEqual([])
    expect(sinc(b)).toMatchObject([{ motivo: expect.stringMatching(/ya la habían cerrado/) }])
    sinc(a); iguales(a, b)
    expect(b.getState().cierres).toHaveLength(1)
    const c = b.getState().cierres[0]
    const mov = (...cambios: object[]) => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId: '#01', cambios }], 1e12).rechazos[0]?.motivo
    expect(mov({ t: 'cierres', id: c.id, op: 'poner', ruta: ['ventas'], v: 1 })).toMatch(/no se puede modificar/)
    expect(mov({ t: 'cierres', id: c.id, op: 'baja' })).toMatch(/no se puede modificar/)
    expect(mov({ t: 'cierres', id: 'z', op: 'alta', v: { ...c, id: 'z' } })).toMatch(/solo se crea/)
    expect(mov({ t: 'cajas', id: c.arqueos[0].id, op: 'poner', ruta: ['contado'], v: 99 })).toMatch(/ya la habían cerrado/)
    expect(mov({ t: 'cuentas', id, op: 'poner', ruta: ['lineas', { id: cuenta(a, id).lineas[0].id }, 'costoUnit'], v: 1 })).toMatch(/ya había/)
  })

  it('reparto: el tablero viaja, la rendición calza y nadie se paga de más', () => {
    const pedido = (t: Tienda) => {
      const id = t.getState().crearPedido('delivery', { nombre: 'Camila', telefono: '9 1234 5678', direccion: 'Los Aromos 123' }, { reparto: { envio: 1500 } })
      pedir(t, id, 'Limonada'); t.getState().enviarComanda(id)
      t.getState().marcarItems(t.getState().comandas.filter((k) => k.cuentaId === id).flatMap((k) => k.items.map((i) => i.id)), 'listo')
      return id
    }
    const [id, otro] = [pedido(a), pedido(a)]
    expect(sinc(a)).toEqual([]); sinc(b)
    // Dos cajeros sin conexión despachan el mismo pedido: vale el primero.
    expect(a.getState().despachar([id, otro], 'r1', 5000, false)).toBeUndefined()
    expect(b.getState().despachar([id], 'r1', 0, false)).toBeUndefined()
    expect(sinc(a)).toEqual([])
    expect(sinc(b)).toMatchObject([{ motivo: expect.stringMatching(/ya había salido/) }])
    iguales(a, b)
    const s = b.getState().salidas[0]
    const mov = (...cambios: object[]) => enviar(EA, [{ id: crypto.randomUUID(), usuarioId: '#01', fecha: new Date().toISOString(), cambios }], 0).rechazos[0]?.motivo
    expect(mov({ t: 'cuentas', id, op: 'poner', ruta: ['reparto', 'pago'], v: 90_000 })).toMatch(/pago al repartidor/)
    expect(mov({ t: 'salidas', id: s.id, op: 'poner', ruta: ['cambio'], v: 0 })).toMatch(/no se puede bajar/)
    expect(mov({ t: 'salidas', id: s.id, op: 'baja' })).toMatch(/no se puede borrar/)
    b.getState().marcarParada(s.id, id, { resultado: 'entregado', metodo: 'efectivo' })
    b.getState().marcarParada(s.id, otro, { resultado: 'fallido' })
    expect(sinc(b)).toEqual([]); sinc(a); iguales(a, b)
    expect(mov(...['rendidaEn', 'pago', 'debe', 'entregado'].map((k) => ({ t: 'salidas', id: s.id, op: 'poner', ruta: [k], v: k === 'rendidaEn' ? 'x' : 0 })))).toMatch(/no calza/)
    // Las dos cajas rinden a la vez: se cobra una sola.
    a.getState().rendir(s.id, 1000); b.getState().rendir(s.id, 1000)
    expect(sinc(a)).toEqual([])
    expect(sinc(b)).toMatchObject([{ motivo: expect.stringMatching(/ya se había rendido/) }])
    iguales(a, b)
    expect(cuenta(b, id)).toMatchObject({ estado: 'cerrada', pagos: [{ salidaId: s.id }] })
    expect(cuenta(b, id).pagos).toHaveLength(1)
    expect(cuenta(b, otro).estado).toBe('abierta')
  })

  it('apps: nadie cambia el monto ni cobra una venta normal como «app»', () => {
    const r = a.getState().registrarApp({ id: 'rappi', nombre: 'Rappi', codigo: 'Z', total: 9000, comision: 1000 }, true)
    if ('error' in r) throw new Error(r.error)
    pedir(a, r.id, 'Limonada'); a.getState().enviarComanda(r.id)
    const mesa = abrir(a, 'm-2'); pedir(a, mesa); a.getState().enviarComanda(mesa)
    expect(sinc(a)).toEqual([]); sinc(b); iguales(a, b)
    const mov = (...cambios: object[]) => enviar(EA, [{ id: crypto.randomUUID(), usuarioId: '#01', fecha: new Date().toISOString(), cambios }], 0).rechazos[0]?.motivo
    expect(mov({ t: 'cuentas', id: r.id, op: 'poner', ruta: ['app', 'total'], v: 1 })).toMatch(/no se puede modificar/)
    const p = { id: 'p', monto: 10, propina: 0, redondeo: 0, metodo: 'app', usuarioId: '#01', cubre: {} }
    expect(mov({ t: 'cuentas', id: mesa, op: 'alta', ruta: ['pagos', { id: 'p' }], v: p })).toMatch(/no corresponde/)
    expect(b.getState().anularPedido(r.id, 'x', aut(b, 'aut_anular'))).toBeUndefined()
    expect(sinc(b)).toEqual([]); sinc(a); iguales(a, b)
  })

  it('clientes: solo con sesión y permiso, y se borran de verdad', () => {
    const id = a.getState().crearPedido('retiro', { nombre: 'Camila', telefono: '912345678' })
    pedir(a, id, 'Limonada'); a.getState().enviarComanda(id); sinc(a)
    const entrar = (u: string, pin: string) => (local.iniciar_turno(EA, { p_usuario: u, p_pin: pin }) as { token: string }).token
    const rosa = entrar('#01', '739182')
    expect(local.guardar_usuario(EA, { p_token: rosa, p_usuario: { id: '#04', nombre: 'Diego', perfilId: 'garzon' }, p_pin: '482915' })).toHaveProperty('id')
    expect(local.buscar_cliente(EA, { p_clave: '912345678' })).toHaveProperty('error')
    expect(local.buscar_cliente(EA, { p_token: entrar('#04', '482915'), p_clave: '912345678' })).toHaveProperty('error')
    expect(local.buscar_cliente(EA, { p_token: rosa, p_clave: '%' })).toEqual({ ficha: undefined })
    expect(local.buscar_cliente(EA, { p_token: rosa, p_clave: '912345678' })).toMatchObject({ ficha: { nombre: 'Camila', pedidos: 1 } })
    expect(local.borrar_cliente(EA, { p_token: rosa, p_clave: '912345678' })).toHaveProperty('error')
    a.getState().anularPedido(id, 'x', aut(a, 'aut_anular')); expect(sinc(a)).toEqual([])
    expect(local.borrar_cliente(EA, { p_token: rosa, p_clave: '912345678' })).toEqual({ ok: true })
    expect(local.buscar_cliente(EA, { p_token: rosa, p_clave: '912345678' })).toEqual({ ficha: undefined })
    sinc(a); sinc(b); iguales(a, b)
    expect(JSON.stringify([a.getState().cuentas, a.getState().comandas])).not.toContain('Camila')
  })

  it('un equipo aprobado pero alterado no puede robar', () => {
    const { token } = local.iniciar_turno(EA, { p_usuario: '#01', p_pin: '739182' }) as { token: string }
    local.guardar_usuario(EA, { p_token: token, p_usuario: a.getState().usuarios.find((x) => x.id === '#04')!, p_pin: '482915' })
    local.iniciar_turno(EA, { p_usuario: '#04', p_pin: '482915' })
    const mov = (usuarioId: string, ...cambios: object[]) => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId, cambios }], 1e12).rechazos[0]?.motivo
    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id); sinc(a)
    const l = cuenta(a, id).lineas[0]
    const caja = a.getState().cajas.find((c) => !c.cerradaEn)!.id
    const c = (...ruta: unknown[]) => ({ t: 'cuentas', id, op: 'poner', ruta })
    const linea = (campo: string, v: unknown) => ({ ...c('lineas', { id: l.id }, campo), v })
    const pago = (x: object = {}) => ({ t: 'cuentas', id, op: 'alta', ruta: ['pagos', { id: 'p' }], v: { id: 'p', monto: 100, propina: 0, redondeo: 0, metodo: 'efectivo', usuarioId: '#04', cajaId: caja, cubre: {}, ...x } })
    // Sin permiso de cobro, a nombre de otro, o por montos absurdos.
    expect(mov('#04', pago())).toMatch(/permiso/)
    expect(mov('#01', pago())).toMatch(/no es válido/)
    expect(mov('#01', pago({ usuarioId: '#01', monto: -100 }))).toMatch(/no es válido/)
    // Bajar la cuenta sin aprobación.
    expect(mov('#04', linea('estado', 'anulada'))).toMatch(/aprobación/)
    expect(mov('#04', linea('descuento', l.precioUnit))).toMatch(/aprobación/)
    expect(mov('#04', linea('descuentoCuenta', 100))).toMatch(/aprobación/)
    expect(mov('#04', linea('consumoPersonal', true))).toMatch(/aprobación/)
    expect(mov('#04', linea('precioUnit', 1))).toMatch(/precio/)
    expect(mov('#04', linea('estado', 'borrador'))).toBeDefined()
    expect(mov('#04', linea('cantidad', 0))).toMatch(/ya había/)
    expect(mov('#04', { t: 'cuentas', id, op: 'baja', ruta: ['lineas', { id: l.id }] })).toMatch(/ya había/)
    expect(mov('#04', { ...c('lineas'), v: [] })).toMatch(/no es válido/)
    expect(mov('#04', { t: 'cuentas', id, op: 'baja' })).toMatch(/no se pueden borrar/)
    expect(mov('#04', { ...c('estado'), v: 'cerrada', n: 1 })).toMatch(/saldo/)
    expect(mov('#04', { ...c('estado'), v: 'anulada', n: 1 })).toMatch(/no se puede anular/)
    // Una aprobación sirve una vez, solo a quien la pidió y solo para lo que se pidió.
    const { autorizacion } = local.autorizar_accion(EA, { p_token: token, p_aprueba: '#01', p_pin: '739182', p_permiso: 'aut_descuento', p_detalle: 'x' })
    const uso = { t: 'autorizaciones', id: autorizacion!.id, op: 'poner', ruta: ['usada'], v: true }
    expect(mov('#04', uso, linea('descuento', 100))).toMatch(/no es válida/)
    expect(mov('#01', uso, linea('estado', 'anulada'))).toMatch(/aprobación/)
    expect(mov('#01', uso, { ...linea('descuento', 100) })).toBeUndefined()
    expect(mov('#01', uso, linea('descuento', 200))).toMatch(/ya se usó/)
    // Caja, stock, plano y turnos ajenos.
    expect(mov('#04', { t: 'cajas', id: caja, op: 'poner', ruta: ['inicial'], v: 0 })).toMatch(/permiso/)
    expect(mov('#01', { t: 'cajas', id: caja, op: 'poner', ruta: ['inicial'], v: 0 })).toMatch(/no se puede/)
    expect(mov('#01', { t: 'cajas', id: caja, op: 'alta', ruta: ['movimientos', { id: 'r' }], v: { id: 'r', tipo: 'retiro', monto: 5000, usuarioId: '#01' } })).toMatch(/aprobación/)
    expect(mov('#04', { t: 'insumos', id: a.getState().insumos[0].id, op: 'sumar', ruta: ['stock', 'central'], v: 5 })).toMatch(/permiso/)
    expect(mov('#04', { t: 'mesas', id: 'm-1', op: 'baja' })).toMatch(/plano/)
    expect(mov('#04', { t: 'turnos', id: 't', op: 'alta', v: { usuarioId: '#01' } })).toMatch(/permiso/)
    // Todo quedó en el registro, y nada cambió salvo el descuento aprobado.
    const r = local.registro_listar(EA, { p_token: token, p_solo_alertas: true })
    expect('registro' in r && r.registro.filter((x) => x.tipo === 'cambio_rechazado').length).toBeGreaterThan(10)
    sinc(b)
    expect(cuenta(b, id)).toMatchObject({ estado: 'abierta', pagos: [], lineas: [{ estado: 'comandada', cantidad: 1, descuento: 100, precioUnit: l.precioUnit }] })
  })

  it('el contexto del día se comparte y las estadísticas solo las ve quien administra', async () => {
    const entrar = (id: string, pin: string) => (local.iniciar_turno(EA, { p_usuario: id, p_pin: pin }) as { token: string }).token
    const token = entrar('#01', '739182')
    local.guardar_usuario(EA, { p_token: token, p_usuario: a.getState().usuarios.find((x) => x.id === '#04')!, p_pin: '482915' })
    const diego = entrar('#04', '482915')
    const hoy = jornadaDe(new Date(), a.getState().config.horaCorte)
    // Dos equipos anotan el mismo día a la vez, sin verse: queda uno y ambos lo ven igual.
    expect(a.getState().guardarDia({ id: hoy, clima: 'lluvia', temperatura: 9, eventos: ['Partido'] })).toBeUndefined()
    b.getState().guardarDia({ id: hoy, clima: 'nublado', eventos: [] })
    expect([...sinc(a), ...sinc(b)]).toEqual([]); sinc(a); sinc(b)
    iguales(a, b)
    b.getState().guardarDia({ id: hoy, clima: 'viento', eventos: ['Partido', 'Show'] })
    expect(sinc(b)).toEqual([]); sinc(a)
    expect(a.getState().dias[0]).toMatchObject({ clima: 'viento', eventos: ['Partido', 'Show'] })
    expect(a.getState().dias[0].temperatura).toBeUndefined()

    const id = abrir(a, 'm-1'); pedir(a, id); a.getState().enviarComanda(id)
    const total = totalCuenta(cuenta(a, id))
    pagar(a, id); a.getState().cerrarCuenta(id)
    expect(cuenta(a, id).estado).toBe('cerrada')
    sinc(a)
    const pedirlas = (t: string, x: object = {}) => local.estadisticas(EA, { p_token: t, p_desde: hoy, p_hasta: hoy, ...x })
    expect(await pedirlas(diego)).toHaveProperty('error')
    expect(await pedirlas('falso')).toHaveProperty('codigo', 'sesion')
    for (const x of [{ p_desde: "x' or 1=1" }, { p_desde: '2020-01-01' }, { p_hasta: '2020-01-01' }]) expect(await pedirlas(token, x)).toHaveProperty('error')
    const r = await pedirlas(token)
    if ('error' in r) throw new Error(r.error)
    expect(r.datos.dias).toEqual([expect.objectContaining({ jornada: hoy, ventas: total, clima: 'viento' })])

    const mov = (usuarioId: string, cambio: object) => enviar(EA, [{ id: Math.random().toString(), fecha: 'x', usuarioId, cambios: [{ t: 'dias', id: hoy, ...cambio }] }], 1e12).rechazos[0]?.motivo
    expect(mov('#04', { op: 'poner', ruta: ['clima'], v: 'lluvia' })).toMatch(/permiso/)
    expect(mov('#01', { op: 'poner', ruta: ['clima'], v: '<b>' })).toMatch(/no es válido/)
    expect(mov('#01', { op: 'baja' })).toMatch(/no es válido/)
    expect(mov('#01', { id: 'cualquiera', op: 'alta', v: { eventos: [] } })).toMatch(/no es válido/)
  })
})

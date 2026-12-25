import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { diferenciaDe, textoCierre } from './cierre'
import { saldoCuenta, totalCuenta } from './cuenta'
import { claveTelefono, enlaceMapa, faseDe, fichaDe, pagoDe, porCobrar, rendicionDe, repartoDe, textoEtiqueta, vueltoDe } from './reparto'
import { useStore } from '../store'
import type { MetodoPago, Reparto } from './types'

const S = () => useStore.getState()
const cta = (id: string) => S().cuentas.find((c) => c.id === id)!
const fase = (id: string) => faseDe(cta(id), S().comandas)
const agregar = (id: string, producto: string, n = 1) => { const p = S().productos.find((x) => x.nombre.startsWith(producto))!; for (let i = 0; i < n; i++) expect(S().agregarProducto(id, p, { comensalId: null })).toBeUndefined() }
const alistar = (id: string) => S().marcarItems(S().comandas.filter((k) => k.cuentaId === id).flatMap((k) => k.items.map((i) => i.id)), 'listo')
const delivery = (x: Partial<Reparto> = {}, telefono = '+56 9 1234 5678') => {
  const id = S().crearPedido('delivery', { nombre: 'Camila', telefono, direccion: 'Los Aromos 123', referencia: 'Portón verde' }, { reparto: { envio: 1500, sector: 'Centro', ...x } })
  agregar(id, 'Limonada', 2)
  expect(S().enviarComanda(id)).toBeUndefined()
  return id
}
const listo = (x?: Partial<Reparto>) => { const id = delivery(x); alistar(id); return id }
const salida = () => S().salidas[0]
const marcar = (id: string, resultado: 'entregado' | 'fallido', metodo?: MetodoPago) => S().marcarParada(salida().id, id, { resultado, metodo })
const aut = () => { const r = S().autorizar({ permiso: 'aut_anular', detalle: 'x' }, '#01', '123456'); if ('error' in r) throw new Error(r.error); return r.id }

beforeEach(() => {
  S().reiniciarDatos()
  useStore.setState({ promociones: [], cuentas: [], comandas: [], cajas: [], cierres: [], salidas: [], usuarioId: '#01' })
  S().configurar({ reparto: { ...repartoDe(S().config), pagoEntrega: 1000, repartidores: [{ id: 'p', nombre: 'Pedro' }, { id: 'j', nombre: 'Juana' }] } })
  S().abrirCaja(50_000)
})

describe('delivery', () => {
  it('recorre el tablero y el envío se cobra aparte del consumo', () => {
    const id = S().crearPedido('delivery', { nombre: 'Camila', direccion: 'x' }, { reparto: { envio: 1500 } })
    expect([fase(id), totalCuenta(cta(id))]).toEqual(['nuevo', 0])
    agregar(id, 'Limonada'); S().enviarComanda(id)
    expect(totalCuenta(cta(id))).toBe(cta(id).lineas[0].precioUnit + 1500)
    const item = S().comandas[S().comandas.length - 1].items[0].id
    expect(fase(id)).toBe('nuevo')
    S().marcarItems([item], 'preparando'); expect(fase(id)).toBe('preparacion')
    S().marcarItems([item], 'listo'); expect(fase(id)).toBe('listo')
    expect(S().despachar([id], 'p', 0, false)).toBeUndefined(); expect(fase(id)).toBe('camino')
  })

  it('la rendición cuadra: vuelto + cobrado − ganancia, y la caja también', () => {
    const [a, b, c] = [listo(), listo({ previsto: 'debito' }), listo()]
    const total = totalCuenta(cta(a))
    expect(S().despachar([a, b, c], 'p', 10_000, false)).toBeUndefined()
    expect(S().rendir(salida().id, 0)).toMatch(/Marca qué pasó/)
    expect(S().cerrarCaja(0)).toMatch(/Pedro/)
    marcar(a, 'entregado', 'efectivo'); marcar(b, 'entregado', 'debito'); marcar(c, 'fallido')
    const r = rendicionDe(salida(), S().cuentas)
    expect(r).toEqual({ faltan: 0, efectivo: porCobrar(cta(a)), pago: 2000, debe: 10_000 + porCobrar(cta(a)) - 2000, entregas: 2 })
    expect(S().rendir(salida().id, r.debe - 500)).toBeUndefined()
    expect(S().rendir(salida().id, r.debe)).toMatch(/ya se rindió/)
    expect([cta(a).estado, cta(b).estado, cta(c).estado, fase(c), cta(c).reparto!.intentos]).toEqual(['cerrada', 'cerrada', 'abierta', 'listo', 1])
    expect(cta(b).pagos.map((p) => [p.metodo, p.monto])).toEqual([['debito', total]])
    // En el cajón queda lo inicial + lo cobrado − lo pagado a Pedro − lo que faltó.
    const cajon = 50_000 + r.efectivo - 2000 - 500
    expect(S().cerrarCaja(cajon)).toBeUndefined()
    const x = S().cierres[0]
    expect([diferenciaDe(x), x.arqueos[0].repartidores, x.arqueos[0].difReparto, x.envios]).toEqual([0, 2000, -500, 3000])
    expect(x.repartidores).toEqual([{ nombre: 'Pedro', entregas: 2, efectivo: r.efectivo, pago: 2000, diferencia: -500 }])
    expect(x.productos.reduce((n, k) => n + k.monto, 0) + x.envios!).toBe(x.ventas)
    expect(textoCierre(x).split('\n').every((l) => l.length <= 40)).toBe(true)
  })

  it('si ya estaba pagado, el repartidor no cobra y se le paga a él', () => {
    const id = listo()
    expect(S().registrarPago(id, { monto: saldoCuenta(cta(id)), propina: 0, metodo: 'transferencia', etiqueta: 'Todo' })).toBeUndefined()
    S().despachar([id], 'p', 0, false); marcar(id, 'entregado')
    expect(rendicionDe(salida(), S().cuentas).debe).toBe(-1000)
    expect(S().rendir(salida().id, 0)).toBeUndefined()
    expect([cta(id).pagos.length, salida().entregado]).toEqual([1, -1000])
    expect(S().cerrarCaja(49_000)).toBeUndefined()
    expect(diferenciaDe(S().cierres[0])).toBe(0)
  })

  it('no sale dos veces: ni el pedido ni quien no ha rendido, salvo por turno', () => {
    const [a, b, c] = [listo(), listo(), delivery()]
    expect(S().despachar([c], 'p', 0, false)).toMatch(/no está listo/)
    S().despachar([a], 'p', 0, false)
    expect(S().despachar([a], 'j', 0, false)).toMatch(/no está listo/)
    expect(S().despachar([b], 'p', 0, false)).toMatch(/todavía no rinde/)
    expect(S().despachar([b], 'j', 5000, true)).toBeUndefined()
    alistar(c)
    expect(S().despachar([c], 'j', 2000, true)).toBeUndefined()
    expect(S().salidas).toHaveLength(2)
    expect(salida()).toMatchObject({ repartidor: 'Juana', cambio: 7000, paradas: [{ id: b }, { id: c }] })
  })

  it('quién se queda con el envío', () => {
    const r = repartoDe(S().config)
    expect([pagoDe({ ...r, envioPara: 'local' }, 2000), pagoDe({ ...r, envioPara: 'repartidor' }, 2000), pagoDe(r, 2000)]).toEqual([0, 2000, 1000])
  })

  it('anular completo necesita aprobación, no estar pagado y no ir en camino', () => {
    const [a, b] = [delivery(), listo()]
    expect(S().anularPedido(a, 'x', 'nada')).toMatch(/Autorización/)
    expect(S().anularPedido(a, 'x', aut())).toBeUndefined()
    expect([cta(a).estado, totalCuenta(cta(a)), S().comandas.filter((k) => k.cuentaId === a).flatMap((k) => k.items).every((i) => i.estado === 'anulado')]).toEqual(['cerrada', 0, true])
    S().despachar([b], 'p', 0, false)
    expect(S().anularPedido(b, 'x', aut())).toMatch(/en camino/)
  })
})

describe('retiro y apps', () => {
  it('el retiro se entrega pagado', () => {
    const id = S().crearPedido('retiro', { nombre: 'Rulo' }, { reparto: { envio: 0 } })
    agregar(id, 'Limonada'); S().enviarComanda(id)
    expect(S().entregarPedido(id)).toMatch(/no está listo/)
    alistar(id)
    expect(S().entregarPedido(id)).toMatch(/Falta cobrar/)
    S().registrarPago(id, { monto: saldoCuenta(cta(id)), propina: 0, metodo: 'debito', etiqueta: 'Todo' })
    expect(S().entregarPedido(id)).toBeUndefined()
    expect([fase(id), cta(id).estado]).toEqual(['entregado', 'cerrada'])
  })

  it('una app suma a la venta con su comisión, sin tocar el efectivo', () => {
    const app = { id: 'rappi', nombre: 'Rappi', codigo: 'A1', total: 10_000, comision: 2500 }
    expect(S().registrarApp(app, false)).toHaveProperty('id')
    expect(S().registrarApp(app, false)).toMatchObject({ error: expect.stringMatching(/ya está registrado/) })
    expect(S().registrarApp({ ...app, codigo: 'A2', comision: 99_999 }, false)).toHaveProperty('error')
    const r = S().registrarApp({ ...app, codigo: 'A3', total: 7001, comision: 1000 }, true)
    if ('error' in r) throw new Error(r.error)
    agregar(r.id, 'Limonada'); agregar(r.id, 'Schop'); S().enviarComanda(r.id)
    expect(S().registrarPago(r.id, { monto: 7001, propina: 0, metodo: 'efectivo', etiqueta: 'x' })).toMatch(/no corresponde/)
    alistar(r.id)
    expect(S().entregarPedido(r.id)).toBeUndefined()
    S().cerrarCaja(50_000)
    const c = S().cierres[0]
    expect([diferenciaDe(c), c.ventas]).toEqual([0, 17_001])
    expect(c.apps).toEqual([{ nombre: 'Rappi', pedidos: 2, bruto: 17_001, comision: 3500 }])
    expect(c.productos.reduce((n, k) => n + k.monto, 0)).toBe(7001)
  })
})

describe('cliente y etiqueta', () => {
  it('se reconoce por teléfono, se repite su pedido y se pueden borrar sus datos', () => {
    expect([claveTelefono('+56 9 1234 5678'), claveTelefono('912345678'), claveTelefono('123')]).toEqual(['912345678', '912345678', undefined])
    const id = delivery()
    const f = fichaDe(S().cuentas.filter((c) => c.cliente?.clave === '912345678'))!
    expect(f).toMatchObject({ nombre: 'Camila', pedidos: 1, direcciones: [{ direccion: 'Los Aromos 123', sector: 'Centro' }] })
    const otro = S().crearPedido('delivery', { nombre: 'Camila', telefono: '912345678', direccion: 'x' })
    expect(S().repetirPedido(otro, [...f.ultimo.lineas, { productoId: 'no', nombre: 'Viejo', cantidad: 1, mods: [] }])).toEqual(['Viejo'])
    expect(cta(otro).lineas.map((l) => [l.nombre, l.cantidad])).toEqual(f.ultimo.lineas.map((l) => [l.nombre, l.cantidad]))
    expect(S().olvidarCliente('912345678')).toMatch(/en curso/)
    S().anularPedido(id, 'x', aut()); S().anularPedido(otro, 'x', aut())
    expect(S().olvidarCliente('912345678')).toBeUndefined()
    expect(JSON.stringify([S().cuentas, S().comandas])).not.toMatch(/Camila|Aromos|1234/)
  })
  it('la etiqueta dice cuánto cobrar y cuánto vuelto llevar', () => {
    const id = delivery({ pagaCon: 20_000 })
    const t = textoEtiqueta(cta(id))
    expect(t).toContain('REFERENCIA: Portón verde')
    expect(t).toContain('>>> COBRAR ')
    expect(vueltoDe(cta(id))).toBe(20_000 - porCobrar(cta(id)))
    expect(t.split('\n').every((l) => l.length <= 40)).toBe(true)
    S().registrarPago(id, { monto: saldoCuenta(cta(id)), propina: 0, metodo: 'debito', etiqueta: 'Todo' })
    expect(textoEtiqueta(cta(id))).toContain('PAGADO - NO COBRAR')
    expect(enlaceMapa('Ñuble 1, Santiago')).toBe('https://www.google.com/maps/dir/?api=1&destination=%C3%91uble%201%2C%20Santiago')
  })
})

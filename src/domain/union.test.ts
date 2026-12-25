import { describe, expect, it } from 'vitest'
import { colorNuevo, conColores, TONOS } from './colores'
import type { Config, Cuenta, Mesa, Reserva } from './types'
import { disponible, prestar, puestos, sugerir, vecinas } from './union'

const mesa = (id: string, mesas: number, capacidad: number, x: number, mas: Partial<Mesa> = {}): Mesa => ({ id, nombre: id, zonaId: 'z', mesas, capacidad, x, y: 0, forma: 'cuadrada', ...mas })
const cuenta = (mesaId: string, prestamos: Cuenta['prestamos'] = [], estado: Cuenta['estado'] = 'abierta') => ({ id: `c-${mesaId}`, mesaId, estado, prestamos }) as Cuenta
const cfg = { reservaAntelacionMin: 45, reservaToleranciaMin: 30 } as Config
const [m1, m2, m3] = [mesa('1', 1, 2, 0), mesa('2', 2, 4, 20), mesa('3', 1, 4, 40)]
const mesas = [m1, m2, m3]
const estado = (cuentas: Cuenta[] = [], reservas: Reserva[] = []) => ({ mesas, cuentas, reservas, config: cfg })

describe('unir mesas por capacidad', () => {
  it('el ejemplo del local: mesa 1 (2 personas) + 1 mesa y 2 sillas de la mesa 2 = hasta 6; con la otra, hasta 8', () => {
    const v = vecinas(m1, estado(), new Date())
    expect(v.map((m) => m.id)).toEqual(['2', '3'])
    expect(puestos([m1], undefined, [], cfg)).toEqual({ sillas: 2, maximo: 2 })
    expect(puestos([m1], undefined, [], cfg, { 2: 1 }, mesas)).toEqual({ sillas: 4, maximo: 6 })
    expect(puestos([m1], undefined, [], cfg, { 2: 2 }, mesas)).toEqual({ sillas: 6, maximo: 8 })
  })
  it('sugiere lo mínimo: una mesa, la mesa entera, y si no alcanza suma la siguiente', () => {
    expect(sugerir(1, [m2, m3], [])).toEqual({ 2: 1 })
    expect(sugerir(4, [m2, m3], [])).toEqual({ 2: 2 })
    expect(sugerir(5, [m2, m3], [])).toEqual({ 2: 2, 3: 1 })
    expect(sugerir(99, [m2, m3], [])).toEqual({ 2: 2, 3: 1 })
  })
  it('la que presta queda con el resto, y lo recupera al cerrar', () => {
    const p = [{ id: 'p', mesaId: '2', mesas: 1, sillas: 2 }]
    expect(disponible(m2, [cuenta('1', p)])).toEqual({ mesas: 1, sillas: 2 })
    expect(disponible(m2, [cuenta('1', [{ ...p[0], mesas: 2, sillas: 4 }])])).toEqual({ mesas: 0, sillas: 0 })
    expect(disponible(m2, [cuenta('1', p, 'cerrada')])).toEqual({ mesas: 2, sillas: 4 })
    expect(puestos([m1], cuenta('1', p), [cuenta('1', p)], cfg).maximo).toBe(6)
  })
  it('no ofrece ocupadas, reservadas, unidas, de barra ni de otra zona', () => {
    const reserva = { id: 'r', estado: 'pendiente', mesaIds: ['3'], fechaHora: new Date().toISOString() } as Reserva
    expect(vecinas(m1, estado([cuenta('2')], [reserva]), new Date())).toEqual([])
    const raras = [m1, mesa('a', 1, 4, 5, { zonaId: 'y' }), mesa('b', 1, 1, 5, { forma: 'barra' }), mesa('c', 1, 4, 5, { unidaA: 'd' }), mesa('d', 1, 4, 5)]
    expect(vecinas(m1, { ...estado(), mesas: raras }, new Date())).toEqual([])
  })
  it('si otro garzón la ocupó mientras tanto, avisa', () => {
    expect(prestar({ 2: 1 }, vecinas(m1, estado([cuenta('2')]), new Date()), [], () => 'x')).toHaveProperty('error')
    expect(prestar({ 2: 1 }, [m2], [], () => 'x')).toEqual([{ id: 'x', mesaId: '2', mesas: 1, sillas: 2 }])
  })
})

it('cada comensal recibe un color distinto mientras alcancen', () => {
  const g = conColores(Array.from({ length: 12 }, (_, i) => ({ id: String(i), nombre: '' })))
  expect(new Set(g.map((c) => c.color)).size).toBe(TONOS.length)
  expect(g.slice(0, 8).every((c) => c.color! < 8)).toBe(true)
  expect(colorNuevo(g)).toBeLessThan(TONOS.length)
})

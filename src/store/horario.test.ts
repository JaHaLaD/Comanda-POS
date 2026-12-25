import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import { useStore } from '.'
import { conPlantilla } from '../domain/plantillas'
import { fueraDeHorario } from '../domain/promos'

const S = () => useStore.getState()
const a = (h: number, m = 0, dia = 7) => vi.setSystemTime(new Date(2026, 11, dia, h, m)) // 7-12-2026: lunes
const promo = () => S().productos.find((p) => p.nombre.startsWith('Promo 2 churrascos'))!
beforeEach(() => { vi.useFakeTimers(); a(12); S().reiniciarDatos(); useStore.setState({ ...conPlantilla(S(), 'via_veneto'), usuarioId: S().usuarios[0].id }) })
afterEach(() => { vi.useRealTimers() })
const lineas = (id: string) => S().cuentas.find((c) => c.id === id)!.lineas

it('Vía Veneto trae las tres promociones de almuerzo con su horario', () => {
  expect(S().productos.filter((p) => p.horario).map((p) => [p.precio, p.horario!.desde, p.horario!.hasta])).toEqual([[2000, '11:00', '15:00'], [8500, '11:00', '15:00'], [8500, '11:00', '15:00']])
})
it('se agrega solo dentro del horario', () => {
  const id = S().crearPedido('mostrador')
  a(10, 59); expect(S().agregarProducto(id, promo(), {})).toMatch(/Solo de 11:00 a 15:00/)
  a(15); expect(S().agregarProducto(id, promo(), {})).toMatch(/no se vende a esta hora/)
  expect(lineas(id)).toHaveLength(0)
  a(11); expect(S().agregarProducto(id, promo(), {})).toBeUndefined()
  a(14, 59); expect(S().cambiarCantidad(id, lineas(id)[0].id, 1)).toBeUndefined()
  a(15, 1); expect(S().cambiarCantidad(id, lineas(id)[0].id, 1)).toMatch(/No puedes sumar/)
  expect(S().cambiarCantidad(id, lineas(id)[0].id, -1)).toBeUndefined()
})
it('lo anotado a tiempo se envía hasta 15 minutos después, y no más', () => {
  const id = S().crearPedido('mostrador')
  a(14, 58); S().agregarProducto(id, promo(), {})
  a(15, 20); expect(S().enviarComanda(id)).toMatch(/ya no se puede enviar/)
  a(15, 10); expect(S().enviarComanda(id)).toBeUndefined()
  expect(lineas(id)[0].estado).toBe('comandada')
})
it('la venta de una app se registra a cualquier hora', () => {
  a(20)
  const id = S().crearPedido('app', undefined, { app: { id: 'x', nombre: 'App', total: 8500, comision: 0 } as never })
  expect(S().agregarProducto(id, promo(), {})).toBeUndefined()
})
it('respeta los días, cruza la medianoche y se valida al guardar', () => {
  const h = { dias: [5], desde: '22:00', hasta: '02:00' } // viernes
  expect(fueraDeHorario({ horario: h }, new Date(2026, 11, 12, 1))).toBeUndefined()
  expect(fueraDeHorario({ horario: h }, new Date(2026, 11, 12, 22))).toBe('Solo de 22:00 a 02:00 (vie)')
  expect(S().guardarProducto({ ...promo(), horario: { ...h, dias: [] } })).toMatch(/día/)
  expect(S().guardarProducto({ ...promo(), horario: { ...h, hasta: '' } })).toMatch(/horario/)
  expect(S().guardarProducto({ ...promo(), horario: undefined })).toBeUndefined()
  a(23); expect(S().agregarProducto(S().crearPedido('mostrador'), promo(), {})).toBeUndefined()
})

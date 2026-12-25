import { expect, it } from 'vitest'
import { ajustar, demoraDe, peor, tiemposDe } from './tiempos'

it('barra: hasta 2 min normal, 3 y 4 naranjo, 5 o más rojo', () => {
  const barra = { id: 'alcohol', nombre: 'Barra Alcohol' }
  expect([0, 2, 3, 4, 5, 60].map((m) => demoraDe(barra, m))).toEqual(['a_tiempo', 'a_tiempo', 'naranjo', 'naranjo', 'rojo', 'rojo'])
})
it('cada estación usa los suyos', () => {
  expect(demoraDe({ id: 'caliente', nombre: 'Cocina' }, 14)).toBe('a_tiempo')
  expect(demoraDe({ id: 'caliente', nombre: 'Cocina', tiempos: { naranjo: 8, rojo: 12 } }, 12)).toBe('rojo')
  expect(peor(['a_tiempo', 'rojo', 'naranjo'])).toBe('rojo')
  expect(peor([])).toBe('a_tiempo')
})
it('el rojo nunca queda antes que el naranjo', () => {
  const t = tiemposDe({ id: 'alcohol', nombre: '' })
  expect(ajustar(t, 'naranjo', 9)).toEqual({ naranjo: 9, rojo: 10 })
  expect(ajustar(t, 'rojo', 2)).toEqual({ naranjo: 1, rojo: 2 })
  expect(ajustar(t, 'rojo', 0)).toEqual({ naranjo: 1, rojo: 2 })
  expect(ajustar(t, 'naranjo', 9999)).toEqual({ naranjo: 239, rojo: 240 })
})

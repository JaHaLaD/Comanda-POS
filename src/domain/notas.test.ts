import { expect, it } from 'vitest'
import { alternarFrase, MAX_NOTA, tieneFrase } from './notas'

it('las frases se combinan con lo escrito a mano y se quitan sin borrarlo', () => {
  const n = alternarFrase(alternarFrase('sin sal', 'Urgente'), 'Para llevar')
  expect(n).toBe('sin sal · Urgente · Para llevar')
  expect(tieneFrase(n, 'Urgente')).toBe(true)
  expect(alternarFrase(n, 'Urgente')).toBe('sin sal · Para llevar')
  expect(alternarFrase('Urgente', 'Urgente')).toBe('')
})
it('no agrega una frase que no cabe', () => {
  const larga = 'x'.repeat(MAX_NOTA - 2)
  expect(alternarFrase(larga, 'Urgente')).toBe(larga)
})

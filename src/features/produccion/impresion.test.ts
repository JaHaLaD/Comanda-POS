import { beforeEach, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }
  Object.assign(globalThis, { localStorage: mem(), sessionStorage: mem() })
})
import type { Comanda } from '../../domain/types'
import { useStore } from '../../store'
import { guardarImprimeAlEnviar, imprimeAlEnviar, marcarImpresas, porImprimir, recibirComandas, usePreferencias } from './impresion'

const k = (id: string, hace = 0) => ({ id, creadaEn: new Date(Date.now() - hace).toISOString(), items: [], notas: {} }) as unknown as Comanda
beforeEach(() => usePreferencias.setState({ recibir: false, sinEstaciones: [], impresas: [] }))

it('imprime cada comanda una vez y nunca lo anterior a encenderlo', () => {
  useStore.setState({ comandas: [k('a')] })
  recibirComandas(true)
  expect(porImprimir([k('a'), k('b')]).map((x) => x.id)).toEqual(['b'])
  marcarImpresas(['b'])
  expect(porImprimir([k('a'), k('b'), k('vieja', 13 * 3600_000)])).toEqual([])
})
it('quien recibe todo no repite lo que envía', () => {
  guardarImprimeAlEnviar(true)
  expect(imprimeAlEnviar()).toBe(true)
  recibirComandas(true)
  expect(imprimeAlEnviar()).toBe(false)
})

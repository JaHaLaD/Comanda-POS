import { expect, it } from 'vitest'
import { ANCHO, cortar, textoTicket, ticketDe } from './ticket'
import type { Comanda, ItemComanda, Usuario } from './types'

const diego = { id: '#04', nombre: 'Diego Muñoz' } as Usuario
const caliente = { id: 'caliente', nombre: 'Cocina Caliente' }
const item = (x: Partial<ItemComanda>): ItemComanda => ({
  id: Math.random().toString(), lineaId: 'l', estacionId: 'caliente', nombre: 'Plato', cantidad: 1, mods: [], comensal: '', estado: 'pendiente', ...x,
})
const comanda = (items: ItemComanda[], x: Partial<Comanda> = {}): Comanda => ({
  id: 'k', numero: 1, cuentaId: 'c', canal: 'mesa', destino: 'Mesa 12', cabecera: { sector: 'Terraza', clave: 'MESA', valor: '12' },
  garzonId: '#04', creadaEn: new Date(2026, 0, 5, 21, 14).toISOString(), notas: {}, items, ...x,
})

it('imprime exactamente la plantilla del local', () => {
  const k = comanda([
    item({ nombre: 'Hamburguesa Italiana', comensal: 'Biggie', mods: ['Tres cuartos', 'Mayo casera'], nota: 'Poca palta, ají adentro' }),
    item({ nombre: 'Lomo Vetado 300g', comensal: 'Carlos', mods: ['A punto'] }),
    item({ nombre: 'Ceviche', estacionId: 'fria', comensal: 'Otra persona' }),
  ], { notas: { caliente: 'Coordinar salida junto con ensalada de Cocina Fría.' } })
  expect(textoTicket(ticketDe(k, caliente, [diego]))).toBe(`\
========================================
         *** COCINA CALIENTE ***
========================================
SECTOR: Terraza       | MESA: 12
COMENSALES: Biggie, Carlos
GARZÓN: Diego (#04)   | HORA: 21:14
========================================
[1] 1x Hamburguesa Italiana  (Biggie)
    > [Tres Cuartos]
    > [Mayo Casera]
    *** NOTA ***
    Poca palta, ají adentro
----------------------------------------
[2] 1x Lomo Vetado 300g      (Carlos)
    > [A Punto]
========================================
>>> MENSAJE PARA COCINA CALIENTE <<<
Coordinar salida junto con ensalada de
Cocina Fría.
========================================`)
})

it('nunca se pasa de 40 columnas ni pierde texto', () => {
  const largo = 'Hamburguesa doble con palta tomate y mayonesa de la casa'
  const k = comanda(
    [item({ nombre: largo, comensal: 'Maximiliano Fernández de la Fuente Larraín', mods: ['Extra '.repeat(10).trim()], nota: 'x'.repeat(90), parteDe: largo })],
    { cabecera: { sector: 'Terraza del segundo piso', clave: 'CLIENTE', valor: 'María Fernanda Valdivieso' }, notas: { caliente: 'Todo junto '.repeat(9) } },
  )
  const lineas = textoTicket(ticketDe(k, { id: 'caliente', nombre: 'Cocina Caliente del Segundo Piso Norte' }, [diego])).split('\n')
  expect(Math.max(...lineas.map((l) => l.length))).toBeLessThanOrEqual(ANCHO)
  expect(lineas.join('').match(/x{4,}/g)!.join('')).toHaveLength(90)
})

it('un compartido involucra a quienes lo comparten y lo anulado no se imprime', () => {
  const t = ticketDe(comanda([
    item({ nombre: 'Tabla', comensal: 'Compartido', comensales: ['Ana', 'Leo'] }),
    item({ nombre: 'Sopa', comensal: 'Eva', comensales: ['Eva'], estado: 'anulado' }),
  ]), caliente, [diego])
  expect(t.comensales).toEqual(['Ana', 'Leo'])
  expect(textoTicket(t)).not.toContain('Sopa')
})

it('las comandas antiguas sin cabecera siguen funcionando', () => {
  expect(ticketDe(comanda([item({})], { cabecera: undefined }), caliente, []).cabecera.valor).toBe('12')
})

it('corta por palabras', () => expect(cortar('uno dos tres', 7)).toEqual(['uno dos', 'tres']))

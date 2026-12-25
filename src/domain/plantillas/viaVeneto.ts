import type { Componente, Datos, Mesa, Opcion, Paso, Producto } from '../types'
import type { Catalogo } from '.'
import { CARTA, type Fila } from './viaVenetoCarta'

const id = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const op = (nombre: string, precio = 0): Opcion => ({ id: id(nombre), nombre, precio })
const elegir = (titulo: string, opciones: Opcion[], componenteId?: string): Paso => ({ id: id(titulo), titulo, obligatorio: true, max: 1, opciones, ...(componenteId && { componenteId }) })

const mayonesa = (componenteId?: string) => elegir('Mayonesa', [op('Mayonesa casera'), op('Mayonesa tradicional'), op('Sin mayonesa')], componenteId)
const michelado = (titulo = '¿Michelado?') => elegir(titulo, [op('Solo shop'), op('Con sal y limón'), op('Con sal, merkén y limón')])
const agregados = (): Paso => ({ id: 'agregados', titulo: 'Agregados', obligatorio: false, max: 8, opciones: CARTA.agregados.map(([n, , p]) => op(n, p)) })
const LITROS = ['Stella Artois', 'Budweiser', 'Quilmes']
const COCTELES = ['Piña colada', 'Daiquiri', 'Mojito', 'Pisco sour']

type Seccion = { categoria: string; estacion: string; filas: string[]; pasos?: (f: Fila) => Paso[] }
const conPan = (grande: string) => (f: Fila) => [elegir('Tamaño', [op('Normal 18 cm'), op(`Grande ${grande} cm`, f[3])]), mayonesa(), agregados()]
const sandwich = () => [mayonesa(), agregados()]
const SECCIONES: Seccion[] = [
  { categoria: 'Vienesas', estacion: 'caliente', filas: ['vienesas'], pasos: conPan('28') },
  { categoria: 'Vegetarianos', estacion: 'caliente', filas: ['vegetariano'], pasos: conPan('27') },
  { categoria: 'AS', estacion: 'caliente', filas: ['churrasco18', 'mechada18'], pasos: conPan('27') },
  { categoria: 'Sándwiches', estacion: 'caliente', filas: ['sandwichchurrasco', 'sandwichlomo', 'sandwichhamburguesa', 'sandwichmechada'], pasos: sandwich },
  { categoria: 'Papas fritas', estacion: 'caliente', filas: ['papas'], pasos: () => [mayonesa()] },
  { categoria: 'Chorrillanas y tablas', estacion: 'caliente', filas: ['chorrillanas', 'tablas'], pasos: () => [mayonesa()] },
  { categoria: 'Agregados', estacion: 'caliente', filas: ['agregados'] },
  { categoria: 'Bebidas', estacion: 'sin_alcohol', filas: ['bebidas', 'calientes', 'sin_alcohol'] },
  { categoria: 'Shop', estacion: 'alcohol', filas: ['shop'], pasos: ([n]) => (/^Shop (Royal|Cristal)$/.test(n) ? [michelado()] : /Heineken o Royal/.test(n) ? [elegir('Cerveza', [op('Heineken'), op('Royal')])] : []) },
  { categoria: 'Cervezas', estacion: 'alcohol', filas: ['cervezaslitro', 'cervezas330', 'latas', 'artesanales'] },
  { categoria: 'Combinados y cortos', estacion: 'alcohol', filas: ['combinados'], pasos: ([n]) => (/^Pisco 35/.test(n) ? [elegir('Pisco', [op('35°'), op('40°')])] : []) },
  { categoria: 'Cócteles', estacion: 'alcohol', filas: ['coctelesron', 'coctelespisco', 'cocteleswhisky', 'otroscocteles', 'redbull'] },
]

/** Las promociones de la carta son packs de precio fijo: cada parte sale en su estación. */
const PACKS: [nombre: string, detalle: string, precio: number, partes: [string, string][], pasos?: (parte: (n: number) => string) => Paso[]][] = [
  ...([['Completo italiano', 5000], ['Hamburguesa italiana', 7500], ['Churrasco italiano', 7500]] as const).map(([plato, precio]): typeof PACKS[number] => [
    `Promo ${plato} + papas + Pepsi`, `${plato}, papas fritas y Pepsi de 250 ml`, precio, [[plato, 'caliente'], ['Papas fritas', 'caliente'], ['Bebida', 'sin_alcohol']],
    (k) => [elegir('Bebida', [op('Pepsi 250 ml'), op('Bebida en lata', 600), op('Bebida de medio', 800)], k(3)), mayonesa(k(1))],
  ]),
  ...([['Completo italiano', 7500], ['Hamburguesa italiana', 10000], ['Churrasco italiano', 10000]] as const).map(([plato, precio]): typeof PACKS[number] => [
    `Promo ${plato} + papas + cerveza de litro`, `${plato}, papas fritas y cerveza de 1 litro a elección`, precio, [[plato, 'caliente'], ['Papas fritas', 'caliente'], ['Cerveza de litro', 'alcohol']],
    (k) => [elegir('Cerveza de litro', LITROS.map((x) => op(x)), k(3)), mayonesa(k(1))],
  ]),
  ['Promo Completo pequeño (11:00 a 15:00)', '1 completo pequeño', 2000, [['Completo pequeño', 'caliente']], () => [mayonesa()]],
  ['Promo 2 hamburguesas (11:00 a 15:00)', '2 hamburguesas italianas', 8500, [['2 hamburguesas italianas', 'caliente']], () => [mayonesa()]],
  ['Promo 2 churrascos (11:00 a 15:00)', '2 churrascos italianos', 8500, [['2 churrascos italianos', 'caliente']], () => [mayonesa()]],
  ['Promo 2 Terremotos', 'Dos terremotos', 4000, [['2 Terremotos', 'alcohol']]],
  ['Promo 2 Piscolas Alto del Carmen 35°', 'Dos piscolas con Alto del Carmen de 35°', 7500, [['2 Piscolas Alto del Carmen 35°', 'alcohol']]],
  ['Promo 2 Cócteles', 'Elige el cóctel de cada vaso', 8500, [['2 Cócteles', 'alcohol']], () => [1, 2].map((n) => elegir(`Cóctel ${n}`, COCTELES.map((x) => op(x))))],
  ['Promo 2 Shop Cristal', 'Dos shops de medio litro', 6500, [['2 Shop Cristal', 'alcohol']], () => [michelado('Shop 1'), michelado('Shop 2')]],
  ['Promo 2 Shop Royal', 'Dos shops de medio litro', 7000, [['2 Shop Royal', 'alcohol']], () => [michelado('Shop 1'), michelado('Shop 2')]],
  ['Balde de Sol', 'Balde de cervezas Sol', 13000, [['Balde de Sol', 'alcohol']]],
  ['Promo 2 cervezas de litro', 'Elige dos botellas', 7500, [['2 cervezas de litro', 'alcohol']], () => [1, 2].map((n) => elegir(`Cerveza ${n}`, LITROS.map((x) => op(x))))],
]

function producto(nombre: string, descripcion: string, categoriaId: string, precio: number, partes: [string, string][], pasos: (parte: (n: number) => string) => Paso[] = () => []): Producto {
  const pid = `vv_${categoriaId}_${id(nombre)}`
  const parte = (n: number) => `${pid}-${n}`
  const horario = /\((\d\d:\d\d) a (\d\d:\d\d)\)/.exec(nombre)
  const componentes: Componente[] = partes.map(([n, estacionId], i) => ({ id: parte(i + 1), nombre: n, estacionId, receta: [] }))
  return { id: pid, nombre, ...(descripcion && { descripcion }), categoriaId, precio, componentes, pasos: pasos(parte), activo: true, ...(horario && { horario: { dias: [0, 1, 2, 3, 4, 5, 6], desde: horario[1], hasta: horario[2] } }) }
}

export function viaVeneto(d: Datos): Catalogo {
  const mesas = Array.from({ length: 16 }, (_, i): Mesa => ({
    id: `m-${i + 1}`, nombre: `Mesa ${i + 1}`, zonaId: 'salon', capacidad: 4, mesas: 1, x: 6 + (i % 4) * 23, y: 2 + Math.floor(i / 4) * 24, forma: 'cuadrada',
  }))
  return {
    config: {
      ...d.config, nombreLocal: 'Vía Veneto Shopería', tipo: 'restobar', aforoMaximo: 64, propinaPct: 10,
      canales: { mesa: true, mostrador: true, delivery: true, retiro: true, habitacion: false },
    },
    estaciones: [{ id: 'caliente', nombre: 'Cocina' }, { id: 'alcohol', nombre: 'Barra Alcohol' }, { id: 'sin_alcohol', nombre: 'Barra Sin Alcohol' }],
    insumos: [], promociones: [], zonas: [{ id: 'salon', nombre: 'Salón' }], mesas,
    categorias: ['Promociones', ...SECCIONES.map((s) => s.categoria)].map((nombre) => ({ id: id(nombre), nombre })),
    productos: [
      ...PACKS.map(([n, detalle, precio, partes, pasos]) => producto(n, detalle, 'promociones', precio, partes, pasos)),
      ...SECCIONES.flatMap((s) => s.filas.flatMap((f) => CARTA[f].map((x) =>
        producto(x[0], x[1], id(s.categoria), x[2],
          / \+ papas fritas$/.test(x[0]) ? [[x[0].replace(' + papas fritas', ''), s.estacion], ['Papas fritas', 'caliente']] : [[x[0], s.estacion]],
          () => s.pasos?.(x) ?? [])))),
    ],
  }
}

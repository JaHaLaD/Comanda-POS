import type { Componente, Insumo, Producto } from '../types'

/**
 * Qué lleva cada producto según la carta digital de Vía Veneto. La carta no trae cantidades: solo van las que dice
 * («400 gramos de papas») y las que se venden por unidad. El resto queda en blanco para que lo llene el local.
 */
export interface Sugerencia { insumo?: string; cantidad?: number; igual?: string; nota?: string }
/** El producto no lleva insumos fijos: depende de lo que se elija al pedir. */
export const SEGUN_OPCION = 'Según la opción elegida'

const CONFIRMAR = 'No sale en la carta: confirmar'
const G = ['Palta', 'Tomate', 'Chucrut', 'Salsa americana', 'Queso', 'Poroto verde', 'Ají', 'Champiñones', 'Pimentón asado', 'Churrasco', 'Lomo', 'Mechada', 'Papas fritas', 'Chorizo', 'Carne o pollo', 'Cebolla', 'Mayonesa casera', 'Mayonesa tradicional', 'Menta', 'Frutilla', 'Helado de piña', 'Canela', 'Café', 'Fruta para jugo']
const ML = ['Goma', 'Jugo de limón', 'Ginger ale', 'Pulpa de fruta', 'Pulpa de piña', 'Crema de coco', 'Coca-Cola', 'Bebida para combinado', 'Agua tónica', 'Agua con gas', 'Jugo de naranja', 'Granadina', 'Triple sec', 'Blue curaçao', 'Amaretto', 'Ramazzotti', 'Fernet', 'Manzanilla', 'Vino pipeño', 'Vino dulce', 'Coñac', 'Cacao', 'Leche', 'Fanta',
  'Ron', 'Pisco', 'Whisky', 'Vodka', 'Gin', 'Tequila', 'Vodka Smirnoff', 'Pisco 35°', 'Pisco 40°', 'Ron Bacardi', 'Vodka Absolut', 'Whisky Johnnie Walker etiqueta roja', 'Whisky Johnnie Walker etiqueta negra',
  'Shop Royal (barril)', 'Shop Cristal (barril)', 'Shop Heineken (barril)']
export const unidadSugerida = (insumo: string): Insumo['unidad'] => (G.includes(insumo) ? 'g' : ML.includes(insumo) ? 'ml' : 'un')

/** Cómo escribe la carta cada ingrediente. */
const NOMBRES: Record<string, string> = {
  huevos: 'Huevo', pan: 'Pan de tabla', limon: 'Jugo de limón', 'rodajas de limon': 'Limón', 'rodaja de limon': 'Limón', 'rodaja de naranja': 'Naranja', 'hoja de menta': 'Menta',
  pulpa: 'Pulpa de fruta', 'cerveza corona': 'Corona 330 cc', tonica: 'Agua tónica', 'agua gasificada': 'Agua con gas', smirnoff: 'Vodka Smirnoff', 'canada dry': 'Ginger ale',
}
const plano = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
const DE_LA_CARTA = new Map([...G, ...ML, 'Vienesa', 'Hamburguesa', 'Huevo', 'Red Bull', 'Red Bull tropical'].map((n) => [plano(n), n]))
export const ingredientes = (descripcion: string): string[] => descripcion.replace(/\.$/, '').split(/,\s*|\s+y\s+/).map(plano)
  .filter((t) => t !== 'mayonesa') // La mayonesa se elige al pedir: va en Opciones.
  .map((t) => NOMBRES[t] ?? DE_LA_CARTA.get(t) ?? `¿${t}?`)

const NOTAS: Record<string, string> = {
  'Carne o pollo': 'La carta deja elegir: usa el que más se vende', Cacao: '¿Licor o polvo? Confirmar',
  Ron: 'Confirmar qué marca se usa', Pisco: 'Confirmar qué marca se usa', Whisky: 'Confirmar qué marca se usa', Vodka: 'Confirmar qué marca se usa', Gin: 'Confirmar qué marca se usa', Tequila: 'Confirmar qué marca se usa',
}
const uno = (insumo: string, nota?: string): Sugerencia => ({ insumo, cantidad: 1, ...(nota && { nota }) })
const sin = (insumo: string, nota = NOTAS[insumo]): Sugerencia => ({ insumo, ...(nota && { nota }) })
const deCarta = (d: string) => ingredientes(d).map((i) => (['Vienesa', 'Hamburguesa'].includes(i) ? uno(i) : sin(i)))
const LICORES = ['Ron Bacardi', 'Vodka Absolut', 'Whisky Johnnie Walker etiqueta roja', 'Whisky Johnnie Walker etiqueta negra']

/** Las promociones repiten productos de la carta. */
const IGUALES: Record<string, [producto: string, veces: number, nota?: string]> = {
  'Completo italiano': ['Vienesa italiana', 1], 'Completo pequeño': ['Vienesa completo', 1, 'Confirmar qué completo es'],
  'Hamburguesa italiana': ['Hamburguesa italiana', 1], '2 hamburguesas italianas': ['Hamburguesa italiana', 2],
  'Churrasco italiano': ['Churrasco italiano', 1], '2 churrascos italianos': ['Churrasco italiano', 2],
  '2 Terremotos': ['Terremoto', 2], '2 Shop Cristal': ['Shop Cristal', 2], '2 Shop Royal': ['Shop Royal', 2],
}
const POR_OPCION: Sugerencia = { igual: SEGUN_OPCION, nota: 'Se llena en la hoja Opciones' }

export function sugerirReceta(p: Producto, c: Componente): Sugerencia[] | undefined {
  if (!p.id.startsWith('vv_')) return undefined
  const [n, d] = [p.nombre, p.descripcion ?? '']
  if (c.nombre === 'Papas fritas' && p.componentes.length > 1) return [sin('Papas fritas')]
  switch (p.categoriaId) {
    case 'promociones': {
      const igual = IGUALES[c.nombre]
      if (igual) return [{ igual: igual[0], cantidad: igual[1], ...(igual[2] && { nota: igual[2] }) }]
      if (c.nombre === 'Balde de Sol') return [sin('Sol 330 cc', 'Cuántas botellas trae el balde')]
      if (c.nombre.startsWith('2 Piscolas')) return [sin('Pisco 35°', 'Para los dos vasos'), sin('Bebida para combinado', 'Para los dos vasos')]
      if (c.nombre === '2 Cócteles') return [{ nota: 'Aproximación: escribe en «Igual que» el cóctel que más se pide y cantidad 2' }]
      return [POR_OPCION]
    }
    case 'vienesas': case 'vegetarianos': case 'as': return [uno('Pan de completo', CONFIRMAR), ...deCarta(d)]
    case 'sandwiches': return [uno('Pan de sándwich', CONFIRMAR), ...deCarta(d)]
    case 'papas_fritas': {
      const [papas, vienesas] = [/(\d+) gramos/.exec(d), /(\d+) vienesas/.exec(d)]
      return [{ insumo: 'Papas fritas', cantidad: Number(papas![1]), nota: 'Según la carta' }, ...(vienesas ? [{ insumo: 'Vienesa', cantidad: Number(vienesas[1]), nota: 'Según la carta' }] : [])]
    }
    case 'chorrillanas_y_tablas': return [...(n.startsWith('Chorrillana') ? [sin('Papas fritas', CONFIRMAR)] : []), ...ingredientes(d).map((i) => sin(i))]
    case 'agregados': return [sin({ 'Mayo casera': 'Mayonesa casera', Americana: 'Salsa americana' }[n] ?? n)].map((x) => (x.insumo === 'Vienesa' || x.insumo === 'Huevo' ? { ...x, cantidad: 1 } : x))
    case 'bebidas':
      if (n === 'Jugos naturales') return [sin('Fruta para jugo', CONFIRMAR)]
      if (n === 'Té') return [uno('Té (bolsita)', CONFIRMAR)]
      if (n === 'Café americano') return [sin('Café', CONFIRMAR)]
      if (n === 'Capuccino') return [sin('Café', CONFIRMAR), sin('Leche', CONFIRMAR)]
      return [uno(n)]
    case 'cervezas': return [uno(n)]
    case 'shop':
      if (n === 'Shop Fanshop') return [sin('Shop Cristal (barril)', 'Confirmar cerveza y mezcla: entre las dos, 500 ml'), sin('Fanta', 'Confirmar cerveza y mezcla: entre las dos, 500 ml')]
      if (n.startsWith('Pitcher Heineken')) return [POR_OPCION]
      if (n.startsWith('Pitcher')) return [sin('Shop Cristal (barril)', 'Cuántos ml trae el pitcher')]
      return [{ insumo: `${n} (barril)`, cantidad: 500, nota: 'Medio litro, según la carta' }]
    case 'combinados_y_cortos': {
      const corto = / corto$/.test(n)
      const mezcla = corto ? [] : [sin('Bebida para combinado', CONFIRMAR)]
      const licor = LICORES.find((l) => n.startsWith(l))
      if (licor) return [sin(licor), ...mezcla]
      if (n.startsWith('Pisco 35° o')) return [POR_OPCION, ...mezcla]
      if (n.startsWith('Pisco 35° /')) return [sin('Pisco 35°', 'O Pisco 40°: usa el que más se vende')]
      if (n.startsWith('Gin con gin')) return [sin('Gin'), sin('Ginger ale', 'La carta dice «gin con gin»: confirmar con qué va')]
      if (n.startsWith('Fernet')) return [sin('Fernet'), sin('Manzanilla')]
      if (n.startsWith('Pisco con')) return [sin('Pisco 35°', 'Confirmar cuál se usa'), sin('Manzanilla')]
      return [sin(n === 'Gin' ? 'Gin' : 'Tequila')]
    }
    case 'cocteles': return ingredientes(d).map((i) => sin(i))
  }
  return undefined
}

const OPCIONES: Record<string, Sugerencia> = {
  'Mayonesa|Mayonesa casera': sin('Mayonesa casera'), 'Mayonesa|Mayonesa tradicional': sin('Mayonesa tradicional'),
  'Agregados|Mayo casera': sin('Mayonesa casera'), 'Agregados|Americana': sin('Salsa americana'), 'Agregados|Vienesa': uno('Vienesa'), 'Agregados|Huevo': uno('Huevo'),
  ...Object.fromEntries(['Palta', 'Tomate', 'Chucrut', 'Queso'].map((x) => [`Agregados|${x}`, sin(x)])),
  'Pisco|35°': sin('Pisco 35°'), 'Pisco|40°': sin('Pisco 40°'),
  'Cerveza|Heineken': sin('Shop Heineken (barril)', 'Cuántos ml trae el pitcher'), 'Cerveza|Royal': sin('Shop Royal (barril)', 'Cuántos ml trae el pitcher'),
  'Bebida|Pepsi 250 ml': uno('Pepsi 250 ml'), 'Bebida|Bebida en lata': uno('Bebida de lata'), 'Bebida|Bebida de medio': uno('Bebida de medio'),
  ...Object.fromEntries(['Cerveza de litro', 'Cerveza 1', 'Cerveza 2'].flatMap((t) => [['Stella Artois', 'Stella litro'], ['Budweiser', 'Budweiser litro'], ['Quilmes', 'Quilmes litro']].map(([o, i]) => [`${t}|${o}`, uno(i)]))),
}
export function sugerirOpcion(p: Producto, titulo: string, opcion: string): Sugerencia | undefined {
  if (!p.id.startsWith('vv_')) return undefined
  if (titulo === 'Tamaño' && opcion.startsWith('Grande')) return { nota: 'Opcional: el insumo que más aumenta en el grande, y cuánto más lleva' }
  return OPCIONES[`${titulo}|${opcion}`]
}

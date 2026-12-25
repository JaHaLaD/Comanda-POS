import { datosDePrueba } from '../../store/seed'
import type { Datos } from '../types'
import { viaVeneto } from './viaVeneto'

/** Con qué parte un local: carta, mesas, estaciones y configuración. Las personas y sus PIN no cambian. */
export type Catalogo = Pick<Datos, 'config' | 'estaciones' | 'insumos' | 'categorias' | 'productos' | 'promociones' | 'zonas' | 'mesas'>
export type IdPlantilla = 'vacio' | 'ejemplo' | 'via_veneto'

const vacio = (d: Datos): Catalogo => ({
  config: { ...d.config, nombreLocal: 'Mi local' },
  estaciones: [{ id: 'caliente', nombre: 'Cocina' }, { id: 'alcohol', nombre: 'Barra Alcohol' }, { id: 'sin_alcohol', nombre: 'Barra Sin Alcohol' }],
  insumos: [], categorias: [], productos: [], promociones: [], zonas: [{ id: 'salon', nombre: 'Salón' }], mesas: [],
})
const ejemplo = ({ config, estaciones, insumos, categorias, productos, promociones, zonas, mesas }: Datos): Catalogo => ({ config, estaciones, insumos, categorias, productos, promociones, zonas, mesas })

export const PLANTILLAS: { id: IdPlantilla; nombre: string; detalle: string; armar: (d: Datos) => Catalogo }[] = [
  { id: 'vacio', nombre: 'Local vacío', detalle: 'Sin productos ni mesas. Solo trae tres estaciones: Cocina, Barra Alcohol y Barra Sin Alcohol.', armar: vacio },
  { id: 'via_veneto', nombre: 'Vía Veneto Shopería', detalle: 'Su carta digital: 187 productos con precios, tamaños y promociones, y 16 mesas. Sin inventario.', armar: viaVeneto },
  { id: 'ejemplo', nombre: 'Carta de ejemplo', detalle: 'Un restobar inventado, con mesas e inventario, para conocer el programa.', armar: ejemplo },
]

/** Los mismos datos con otra carta y sin ventas. Personas y perfiles no cambian. */
export function conPlantilla(d: Datos, id: IdPlantilla): Datos {
  const base = id === 'ejemplo' ? { ...datosDePrueba(), config: d.config } : d
  return {
    ...d, ...PLANTILLAS.find((p) => p.id === id)!.armar(base),
    turnos: d.turnos.filter((t) => !t.fin), autorizaciones: [], movimientosStock: [], compras: [], reservas: [], cuentas: [], comandas: [], cajas: [], cierres: [], salidas: [], dias: [], contadores: { cuenta: 0, comanda: 0 },
  }
}

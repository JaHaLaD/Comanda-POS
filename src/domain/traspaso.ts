import { cargaInicial, type Cambio } from './movimientos'
import type { Datos, Perfil, Usuario } from './types'

/** Lleva a Comanda Servidor el archivo que descarga la versión anterior en Configuración → Pruebas y respaldo. */

const LISTAS = [
  'usuarios', 'perfiles', 'turnos', 'autorizaciones', 'estaciones', 'insumos', 'movimientosStock', 'categorias', 'productos', 'promociones',
  'zonas', 'mesas', 'reservas', 'cuentas', 'comandas', 'cajas', 'compras', 'cierres', 'salidas', 'dias',
] as const satisfies (keyof Datos)[]
const DE_VENTAS = ['turnos', 'autorizaciones', 'movimientosStock', 'compras', 'reservas', 'cuentas', 'comandas', 'cajas', 'cierres', 'salidas', 'dias'] as const satisfies (keyof Datos)[]

/** Las listas que se agregaron después no vienen en los respaldos antiguos. */
export function completar(d: Partial<Datos>): void {
  d.compras ??= []
  d.cierres ??= []
  d.salidas ??= []
  d.dias ??= []
}

export function leerArchivo(texto: string): Datos | { error: string } {
  try {
    const d = JSON.parse(texto) as Datos
    if (d && typeof d === 'object') completar(d)
    const conId = (x: unknown) => typeof x === 'object' && x !== null && typeof (x as { id?: unknown }).id === 'string'
    if (typeof d?.config === 'object' && d.config && LISTAS.every((k) => Array.isArray(d[k]) && (d[k] as unknown[]).every(conId)) && d.perfiles.length && d.productos.length) return d
    return { error: 'Ese archivo no es un respaldo de Comanda. Descárgalo desde Configuración → Pruebas y respaldo.' }
  } catch { return { error: 'No se pudo leer el archivo. Vuelve a descargarlo.' } }
}

export interface Traspaso { p_cambios: Cambio[]; p_usuarios: Omit<Usuario, 'pinHash' | 'sal' | 'sinPin'>[]; p_perfiles: Perfil[] }
/** Los PIN nunca viajan: cada persona recibe uno nuevo en el servidor. */
export function paraTraspasar(d: Datos, conVentas: boolean): Traspaso {
  const datos: Datos = { ...d, config: { ...d.config, modoPruebas: false } }
  if (!conVentas) for (const k of DE_VENTAS) (datos as unknown as Record<string, unknown[]>)[k] = []
  if (!conVentas) datos.mesas = d.mesas.map(({ unionTemporal, unidaA, ...m }) => (unidaA && !unionTemporal ? { ...m, unidaA } : m))
  return {
    p_cambios: cargaInicial(datos).flat(), p_perfiles: d.perfiles,
    p_usuarios: d.usuarios.filter((u) => conVentas || u.activo).map(({ pinHash: _p, sal: _s, sinPin: _n, ...u }) => u),
  }
}

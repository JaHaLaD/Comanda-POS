import {
  BadgePercent, BarChart3, Bike, CalendarClock, ChefHat, ClipboardList, LayoutGrid, Package, ReceiptText, Settings, ShieldCheck, Truck, Users, Wallet, Zap, type LucideIcon,
} from 'lucide-react'
import type { ComponentType } from 'react'
import type { Config, Permiso } from '../domain/types'
import { Auditoria } from '../features/admin/Auditoria'
import { Carta } from '../features/admin/Carta'
import { Compras } from '../features/admin/Compras'
import { Configuracion } from '../features/admin/Configuracion'
import { Equipo } from '../features/admin/Equipo'
import { Inventario } from '../features/admin/Inventario'
import { Promociones } from '../features/admin/Promociones'
import { Estadisticas } from '../features/estadisticas/Estadisticas'
import { CajaVista } from '../features/caja/CajaVista'
import { Mesas } from '../features/mesas/Mesas'
import { Entregas } from '../features/reparto/Entregas'
import { Pedidos } from '../features/reparto/Pedidos'
import { conApps, repartoDe } from '../domain/reparto'
import { VentaRapida } from '../features/pedido/VentaRapida'
import { Produccion } from '../features/produccion/Produccion'
import { Reservas } from '../features/reservas/Reservas'

export interface Modulo {
  id: string
  nombre: string
  Icono: LucideIcon
  permiso: Permiso
  Vista: ComponentType
  canal?: (c: Config['canales'], todo: Config) => boolean
}

export const MODULOS: Modulo[] = [
  { id: 'mesas', nombre: 'Mesas', Icono: LayoutGrid, permiso: 'mesas', Vista: Mesas, canal: (c) => c.mesa },
  { id: 'venta', nombre: 'Venta rápida', Icono: Zap, permiso: 'venta_rapida', Vista: VentaRapida, canal: (c) => c.mostrador },
  { id: 'pedidos', nombre: 'Pedidos', Icono: Truck, permiso: 'pedidos', Vista: Pedidos, canal: (c, t) => c.delivery || c.retiro || c.habitacion || conApps(t) },
  { id: 'entregas', nombre: 'Mis entregas', Icono: Bike, permiso: 'reparto', Vista: Entregas, canal: (c, t) => c.delivery && repartoDe(t).celular },
  { id: 'produccion', nombre: 'Producción', Icono: ChefHat, permiso: 'produccion', Vista: Produccion },
  { id: 'reservas', nombre: 'Reservas', Icono: CalendarClock, permiso: 'reservas', Vista: Reservas, canal: (c) => c.mesa },
  { id: 'caja', nombre: 'Caja', Icono: Wallet, permiso: 'caja', Vista: CajaVista },
  { id: 'carta', nombre: 'Carta', Icono: ClipboardList, permiso: 'carta', Vista: Carta },
  { id: 'promos', nombre: 'Promociones', Icono: BadgePercent, permiso: 'promos', Vista: Promociones },
  { id: 'inventario', nombre: 'Inventario', Icono: Package, permiso: 'inventario', Vista: Inventario },
  { id: 'compras', nombre: 'Compras', Icono: ReceiptText, permiso: 'inventario', Vista: Compras },
  { id: 'estadisticas', nombre: 'Estadísticas', Icono: BarChart3, permiso: 'configurar', Vista: Estadisticas },
  { id: 'equipo', nombre: 'Equipo', Icono: Users, permiso: 'equipo', Vista: Equipo },
  { id: 'auditoria', nombre: 'Autorizaciones', Icono: ShieldCheck, permiso: 'auditoria', Vista: Auditoria },
  { id: 'configuracion', nombre: 'Configuración', Icono: Settings, permiso: 'configurar', Vista: Configuracion },
]

export const moduloVisible = (m: Modulo, puede: (p: Permiso) => boolean, c: Config) => puede(m.permiso) && (m.canal?.(c.canales, c) ?? true)

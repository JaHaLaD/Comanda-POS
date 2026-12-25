import {
  BadgePercent, CalendarClock, ChefHat, ClipboardList, LayoutGrid, Package, ReceiptText, Settings, ShieldCheck, Truck, Users, Wallet, Zap, type LucideIcon,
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
import { CajaVista } from '../features/caja/CajaVista'
import { Mesas } from '../features/mesas/Mesas'
import { Pedidos } from '../features/pedido/Pedidos'
import { VentaRapida } from '../features/pedido/VentaRapida'
import { Produccion } from '../features/produccion/Produccion'
import { Reservas } from '../features/reservas/Reservas'

export interface Modulo {
  id: string
  nombre: string
  Icono: LucideIcon
  permiso: Permiso
  Vista: ComponentType
  canal?: (c: Config['canales']) => boolean
}

export const MODULOS: Modulo[] = [
  { id: 'mesas', nombre: 'Mesas', Icono: LayoutGrid, permiso: 'mesas', Vista: Mesas, canal: (c) => c.mesa },
  { id: 'venta', nombre: 'Venta rápida', Icono: Zap, permiso: 'venta_rapida', Vista: VentaRapida, canal: (c) => c.mostrador },
  { id: 'pedidos', nombre: 'Pedidos', Icono: Truck, permiso: 'pedidos', Vista: Pedidos, canal: (c) => c.delivery || c.retiro || c.habitacion },
  { id: 'produccion', nombre: 'Producción', Icono: ChefHat, permiso: 'produccion', Vista: Produccion },
  { id: 'reservas', nombre: 'Reservas', Icono: CalendarClock, permiso: 'reservas', Vista: Reservas, canal: (c) => c.mesa },
  { id: 'caja', nombre: 'Caja', Icono: Wallet, permiso: 'caja', Vista: CajaVista },
  { id: 'carta', nombre: 'Carta', Icono: ClipboardList, permiso: 'carta', Vista: Carta },
  { id: 'promos', nombre: 'Promociones', Icono: BadgePercent, permiso: 'promos', Vista: Promociones },
  { id: 'inventario', nombre: 'Inventario', Icono: Package, permiso: 'inventario', Vista: Inventario },
  { id: 'compras', nombre: 'Compras', Icono: ReceiptText, permiso: 'inventario', Vista: Compras },
  { id: 'equipo', nombre: 'Equipo', Icono: Users, permiso: 'equipo', Vista: Equipo },
  { id: 'auditoria', nombre: 'Autorizaciones', Icono: ShieldCheck, permiso: 'auditoria', Vista: Auditoria },
  { id: 'configuracion', nombre: 'Configuración', Icono: Settings, permiso: 'configurar', Vista: Configuracion },
]

export const moduloVisible = (m: Modulo, puede: (p: Permiso) => boolean, c: Config) => puede(m.permiso) && (m.canal?.(c.canales) ?? true)

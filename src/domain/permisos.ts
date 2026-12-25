import type { Perfil, Permiso, PermisoAutorizacion, Usuario } from './types'

export const PERMISOS: { id: Permiso; nombre: string; grupo: string }[] = [
  { id: 'mesas', nombre: 'Atender mesas y tomar pedidos', grupo: 'Servicio' },
  { id: 'venta_rapida', nombre: 'Venta rápida en barra o mostrador', grupo: 'Servicio' },
  { id: 'pedidos', nombre: 'Delivery, retiro y habitaciones', grupo: 'Servicio' },
  { id: 'reparto', nombre: 'Marcar sus propias entregas (repartidor)', grupo: 'Servicio' },
  { id: 'reservas', nombre: 'Gestionar reservas', grupo: 'Servicio' },
  { id: 'produccion', nombre: 'Ver pantalla de producción', grupo: 'Servicio' },
  { id: 'cobrar', nombre: 'Cobrar cuentas', grupo: 'Dinero' },
  { id: 'caja', nombre: 'Abrir, mover y cerrar caja', grupo: 'Dinero' },
  { id: 'carta', nombre: 'Editar carta, recetas y modificadores', grupo: 'Administración' },
  { id: 'promos', nombre: 'Editar promociones', grupo: 'Administración' },
  { id: 'inventario', nombre: 'Gestionar inventario', grupo: 'Administración' },
  { id: 'equipo', nombre: 'Gestionar equipo y permisos', grupo: 'Administración' },
  { id: 'auditoria', nombre: 'Ver registro de autorizaciones', grupo: 'Administración' },
  { id: 'configurar', nombre: 'Configurar el establecimiento', grupo: 'Administración' },
  { id: 'aut_anular', nombre: 'Aprobar anulación de platos', grupo: 'Aprobaciones con PIN' },
  { id: 'aut_descuento', nombre: 'Aprobar descuentos y cortesías', grupo: 'Aprobaciones con PIN' },
  { id: 'aut_consumo_personal', nombre: 'Aprobar consumo de personal', grupo: 'Aprobaciones con PIN' },
  { id: 'aut_editar_plano', nombre: 'Aprobar edición del plano', grupo: 'Aprobaciones con PIN' },
  { id: 'aut_retiro', nombre: 'Aprobar retiros de efectivo', grupo: 'Aprobaciones con PIN' },
]

export const NOMBRE_AUTORIZACION: Record<PermisoAutorizacion, string> = {
  aut_anular: 'Anular plato comandado',
  aut_descuento: 'Descuento o cortesía',
  aut_consumo_personal: 'Consumo de personal',
  aut_editar_plano: 'Editar plano',
  aut_retiro: 'Retiro de efectivo',
}

export const permisosDe = (u: Usuario, perfiles: Perfil[]): Permiso[] =>
  u.permisosPropios ?? perfiles.find((p) => p.id === u.perfilId)?.permisos ?? []

export const puede = (u: Usuario | undefined, perfiles: Perfil[], permiso: Permiso) =>
  !!u && u.activo && permisosDe(u, perfiles).includes(permiso)

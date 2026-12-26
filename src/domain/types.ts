import type { ReglaAviso, TipoAviso } from './avisos'

/** Todas las fechas son ISO 8601 y todos los montos son pesos chilenos enteros. */

export type Canal = 'mesa' | 'mostrador' | 'delivery' | 'retiro' | 'habitacion' | 'app'
export type TipoLocal = 'bar' | 'cafeteria' | 'restobar' | 'restaurante' | 'hotel'

export interface Config {
  nombreLocal: string
  tipo: TipoLocal
  aforoMaximo: number
  /** «app» llegó después: sin definir, sigue al delivery. */
  canales: Record<Exclude<Canal, 'app'>, boolean> & { app?: boolean }
  reparto?: Partial<ConfigReparto>
  /** Apps de delivery externas y la comisión que cobra cada una. */
  apps?: AppExterna[]
  bodega: 'unica' | 'multi'
  stockCero: 'bloquear' | 'advertir'
  apertura: 'directa' | 'comensales'
  propinas: 'comun' | 'individual'
  comprobantes: 'interno' | 'sii'
  /** HH:mm. Lo vendido antes de esta hora pertenece a la jornada anterior. */
  horaCorte: string
  minutosAlerta: number
  reservaAntelacionMin: number
  reservaToleranciaMin: number
  propinaPct: number
  /** Personas de más que caben en las cabeceras al juntar mesas. Sin definir: 2. */
  puestosExtraUnion?: number
  /** Frases listas para las notas a estación. Sin definir, se usan las de fábrica (domain/notas.ts). */
  frasesEstacion?: string[]
  /** Inventario (domain/insumos.ts): diferencia aceptable al contar, desde qué % del mínimo es crítico y días de aviso antes de vencer. */
  toleranciaConteo?: number
  stockCriticoPct?: number
  diasVencimiento?: number
  /** Notificaciones: lo que cambió respecto de domain/avisos.ts. */
  avisos?: Partial<Record<TipoAviso, ReglaAviso>>
  /** Un reporte por jornada (suma todas sus cajas) o uno por cada caja. Sin definir: jornada. */
  cierre?: 'jornada' | 'caja'
  /** Oculta el efectivo esperado hasta que se cuenta. Sin definir: sí. */
  arqueoCiego?: boolean
  /** Permite cambiar de perfil desde el encabezado sin PIN. */
  modoPruebas: boolean
}

export interface SectorReparto { id: string; nombre: string; precio: number }
export interface Repartidor {
  id: string
  nombre: string
  /** Su perfil en Equipo, si marca las entregas desde su celular. */
  usuarioId?: string
}
export interface AppExterna { id: string; nombre: string; comision: number }
export interface ConfigReparto {
  cobro: 'fijo' | 'sector' | 'mano'
  precioFijo: number
  sectores: SectorReparto[]
  /** Quién se queda con lo que se cobra por el envío. */
  envioPara: 'local' | 'repartidor' | 'parte'
  /** Con «parte»: lo que gana el repartidor por entrega. */
  pagoEntrega: number
  /** Formas de rendir que se ofrecen al despachar. */
  rinde: { pedido: boolean; salida: boolean; turno: boolean }
  celular: boolean
  repartidores: Repartidor[]
  /** Se agrega a la dirección para que el mapa no la busque en otra ciudad. */
  ciudad: string
  qr: boolean
  minutosDelivery: number
  minutosRetiro: number
}

export type Permiso =
  | 'mesas'
  | 'venta_rapida'
  | 'pedidos'
  | 'reparto'
  | 'cobrar'
  | 'caja'
  | 'produccion'
  | 'reservas'
  | 'promos'
  | 'carta'
  | 'inventario'
  | 'equipo'
  | 'auditoria'
  | 'configurar'
  | 'aut_anular'
  | 'aut_descuento'
  | 'aut_consumo_personal'
  | 'aut_editar_plano'
  | 'aut_retiro'

export type PermisoAutorizacion = Extract<Permiso, `aut_${string}`>

export interface Perfil {
  id: string
  nombre: string
  permisos: Permiso[]
  /** Interfaz «Cero Estrés»: solo mesas y pedidos, sin herramientas técnicas. */
  vistaSimple: boolean
}

export interface Usuario {
  /** Identificador visible, p. ej. «#04». */
  id: string
  nombre: string
  perfilId: string
  pinHash: string
  sal: string
  /** Equipo vinculado: el servidor aún no tiene un PIN para esta persona. */
  sinPin?: boolean
  activo: boolean
  /** Si existe, reemplaza los permisos del perfil. */
  permisosPropios?: Permiso[]
}

export interface Turno {
  id: string
  usuarioId: string
  inicio: string
  fin?: string
}

export interface Autorizacion {
  id: string
  fecha: string
  permiso: PermisoAutorizacion
  detalle: string
  monto?: number
  solicitaId: string
  apruebaId: string
  resultado: 'aprobada' | 'rechazada'
  usada: boolean
  /** Aprobada con la verificación temporal del equipo, sin internet. */
  sinConexion?: boolean
  revisadaPor?: string
}

export interface Estacion {
  id: string
  nombre: string
  /** Minutos desde los que la comanda se pinta naranja y roja. Sin definir: domain/tiempos.ts. */
  tiempos?: { naranjo: number; rojo: number }
}

/** Medida de cocina o barra, estimada: «1 cucharada = 15 g». */
export interface Medida { id: string; nombre: string; cantidad: number }

export interface Insumo {
  id: string
  nombre: string
  unidad: 'g' | 'ml' | 'un'
  /** Costo por unidad de medida, ya limpio y listo para usar. */
  costo: number
  minimo: number
  /** Hasta cuánto reponer. Sin definir: el doble del mínimo. */
  optimo?: number
  /** Cuánto queda utilizable de lo comprado, en %. Sin definir: 100. */
  rendimiento?: number
  /** Diferencia aceptable en un conteo, en ±%. Sin definir: la general. */
  tolerancia?: number
  medidas?: Medida[]
  /** Clave: 'central' o id de estación. Siempre en producto limpio. */
  stock: Record<string, number>
}

export interface ItemReceta {
  insumoId: string
  /** En la unidad del insumo. */
  cantidad: number
  /** Cómo se escribió: «2 cucharadas». Si cambia la medida, cambia la cantidad. */
  medida?: { id: string; veces: number }
}

export interface Componente {
  id: string
  nombre: string
  estacionId: string
  receta: ItemReceta[]
}

export interface Opcion {
  id: string
  nombre: string
  precio: number
  insumoId?: string
  cantidad?: number
  medida?: ItemReceta['medida']
}

export interface Paso {
  id: string
  titulo: string
  obligatorio: boolean
  /** Máximo de opciones elegibles. */
  max: number
  opciones: Opcion[]
  /** El paso aparece solo si se eligió esta opción en un paso anterior. */
  dependeDe?: { pasoId: string; opcionId: string }
  /** Si existe, el modificador se imprime solo en la estación de ese componente. */
  componenteId?: string
}

export interface Categoria {
  id: string
  nombre: string
}

/** Días 0 = domingo … 6 = sábado. Si «hasta» es menor que «desde», termina al día siguiente. */
export interface Horario { dias: number[]; desde: string; hasta: string }

export interface Producto {
  id: string
  nombre: string
  descripcion?: string
  categoriaId: string
  precio: number
  componentes: Componente[]
  pasos: Paso[]
  activo: boolean
  agotadoManual?: boolean
  /** Fuera de estos días y horas no se puede pedir. Sin definir: siempre. */
  horario?: Horario
}

export interface Promocion {
  id: string
  nombre: string
  tipo: 'porcentaje' | 'precio_fijo' | '2x1'
  valor: number
  /** 0 = domingo … 6 = sábado. */
  dias: number[]
  desde: string
  hasta: string
  categoriaIds: string[]
  productoIds: string[]
  activa: boolean
}

export interface Zona {
  id: string
  nombre: string
}

export interface Mesa {
  id: string
  nombre: string
  zonaId: string
  /** Personas que se sientan aquí: una silla por persona. */
  capacidad: number
  /** Con cuántas mesas está armada. Sin definir: 1. */
  mesas?: number
  /** Posición en el plano, en porcentaje del ancho y alto. */
  x: number
  y: number
  forma: 'cuadrada' | 'redonda' | 'barra'
  /** Id de la mesa principal cuando está unida a otra. */
  unidaA?: string
  /** Unida al sentar una reserva de varias mesas; se separa sola al cerrar la cuenta. */
  unionTemporal?: boolean
}

export interface Reserva {
  id: string
  nombre: string
  telefono: string
  personas: number
  fechaHora: string
  mesaIds: string[]
  nota?: string
  estado: 'pendiente' | 'sentada' | 'cancelada' | 'no_llego'
}

export interface Comensal {
  id: string
  nombre: string
  retirado?: boolean
  /** Posición en la paleta (domain/colores.ts). */
  color?: number
}

/** Mesas y sillas que otra mesa del plano presta mientras la cuenta está abierta. */
export interface Prestamo {
  id: string
  mesaId: string
  mesas: number
  sillas: number
}

export interface ModSeleccionado {
  pasoId: string
  titulo: string
  opcionId: string
  nombre: string
  precio: number
}

export interface ConsumoInsumo {
  insumoId: string
  bodegaId: string
  cantidad: number
}

export interface Linea {
  id: string
  productoId: string
  nombre: string
  cantidad: number
  /** Precio de carta, sin modificadores. */
  precioLista: number
  /** Precio unitario cobrado: promoción aplicada más modificadores. */
  precioUnit: number
  mods: ModSeleccionado[]
  nota?: string
  /** null = compartido. */
  comensalId: string | null
  /** Reparto congelado de una línea compartida (se fija al recibir el primer pago). */
  compartidaEntre?: string[]
  estado: 'borrador' | 'comandada' | 'anulada'
  promo?: { id: string; nombre: string; tipo: Promocion['tipo'] }
  descuentoPromo: number
  descuento: number
  motivoDescuento?: string
  /** Si se separó de otra línea ya enviada al mover unidades: la línea que figura en la comanda. */
  separadaDe?: string
  /** Parte de «descuento» que viene de un descuento a toda la cuenta. */
  descuentoCuenta?: number
  motivoCuenta?: string
  consumoPersonal?: boolean
  motivoAnulacion?: string
  insumos: ConsumoInsumo[]
  enviadaEn?: string
  /** Lo que costaron los insumos de una unidad el día que se vendió. Sin receta no se conoce. */
  costoUnit?: number
}

export type MetodoPago = 'efectivo' | 'debito' | 'credito' | 'transferencia' | 'habitacion' | 'app'

export interface Pago {
  id: string
  fecha: string
  jornada: string
  cajaId: string
  usuarioId: string
  metodo: MetodoPago
  monto: number
  propina: number
  /** Ajuste por ley de redondeo en efectivo. */
  redondeo: number
  recibido?: number
  habitacion?: string
  etiqueta: string
  /** Lo cobró el repartidor en esta salida. */
  salidaId?: string
  cubre: Record<string, number>
}

export interface Subgrupo {
  id: string
  nombre: string
  comensalIds: string[]
}

export interface Cliente {
  nombre: string
  telefono?: string
  direccion?: string
  referencia?: string
  habitacion?: string
  /** Últimas cifras del teléfono, para reconocerlo aunque se escriba distinto. */
  clave?: string
}

/** Lo propio de un pedido que se entrega o se retira. */
export interface Reparto {
  /** Lo que paga el cliente por el envío. Va aparte del consumo. */
  envio: number
  sector?: string
  /** Hora prometida. */
  para?: string
  previsto?: MetodoPago
  pagaCon?: number
  salidaId?: string
  /** Lo que gana el repartidor por esta entrega. */
  pago?: number
  entregadoEn?: string
  intentos?: number
}
/** Venta hecha en PedidosYa, Uber Eats, Rappi… La app cobra al cliente y le paga después al local. */
export interface VentaApp { id: string; nombre: string; codigo?: string; total: number; comision: number }

export interface Parada { id: string; resultado?: 'entregado' | 'fallido'; metodo?: MetodoPago }
/** Un repartidor que sale con uno o más pedidos y rinde al volver. */
export interface Salida {
  id: string
  fecha: string
  cajaId: string
  repartidorId: string
  repartidor: string
  /** Quien la despachó. */
  usuarioId: string
  /** Perfil del repartidor, si usa su celular. */
  conductorId?: string
  /** Efectivo que lleva para dar vuelto. */
  cambio: number
  turno?: boolean
  paradas: Parada[]
  rendidaEn?: string
  rendidaPor?: string
  pago?: number
  debe?: number
  entregado?: number
}

export interface Cuenta {
  id: string
  folio: number
  canal: Canal
  mesaId?: string
  cliente?: Cliente
  garzonId: string
  estado: 'abierta' | 'pidiendo_cuenta' | 'cerrada' | 'anulada'
  comensales: Comensal[]
  lineas: Linea[]
  pagos: Pago[]
  /** ahijado → padrino */
  padrinos: Record<string, string>
  subgrupos: Subgrupo[]
  /** Mensajes por estación que saldrán con la próxima comanda. */
  notasEstacion?: Record<string, string>
  partes?: { total: number; pagadas: number }
  consumoPersonalDe?: string
  prestamos?: Prestamo[]
  reparto?: Reparto
  app?: VentaApp
  abiertaEn: string
  ultimoPedidoEn?: string
  cuentaPedidaEn?: string
  cerradaEn?: string
  /** Solo con comprobantes SII: queda en cola hasta conectar un proveedor. */
  boleta?: 'pendiente_envio'
}

export type EstadoItem = 'pendiente' | 'preparando' | 'listo' | 'entregado' | 'anulado'

export interface ItemComanda {
  id: string
  lineaId: string
  estacionId: string
  nombre: string
  /** Nombre del combo cuando el ítem es parte de uno. */
  parteDe?: string
  cantidad: number
  mods: string[]
  nota?: string
  comensal: string
  /** Todos los involucrados; en un compartido, quienes lo comparten. */
  comensales?: string[]
  estado: EstadoItem
  /** Cuándo se marcó listo. */
  listoEn?: string
}

/** Datos de ubicación tal como estaban al enviar la comanda. */
export interface Cabecera {
  sector: string
  /** MESA, CLIENTE, VENTA… */
  clave: string
  valor: string
}

export interface Comanda {
  id: string
  numero: number
  cuentaId: string
  canal: Canal
  destino: string
  cabecera?: Cabecera
  garzonId: string
  creadaEn: string
  notas: Record<string, string>
  items: ItemComanda[]
}

export interface MovimientoCaja {
  id: string
  fecha: string
  tipo: 'retiro' | 'ingreso'
  monto: number
  motivo: string
  usuarioId: string
  apruebaId?: string
}

export interface Caja {
  id: string
  abiertaEn: string
  abiertaPor: string
  inicial: number
  movimientos: MovimientoCaja[]
  cerradaEn?: string
  cerradaPor?: string
  contado?: number
  esperado?: number
}

export interface Arqueo {
  /** El de la caja. */
  id: string
  abiertaEn: string
  cerradaEn: string
  cerradaPor: string
  inicial: number
  ventas: number
  propinas: number
  redondeo: number
  ingresos: number
  retiros: number
  /** Pagado a repartidores, lo que faltó o sobró al rendir y el vuelto que aún llevan. */
  repartidores?: number
  difReparto?: number
  enCalle?: number
  esperado: number
  contado: number
}
interface PorReponer { nombre: string; agotado: boolean; stock: string; minimo: string; comprar: string }
/** Reporte guardado al cerrar. Lleva los nombres escritos: no cambia aunque después cambien la carta o el equipo. */
export interface Cierre {
  id: string
  fecha: string
  jornada: string
  alcance: 'jornada' | 'caja'
  usuarioId: string
  responsable: string
  local: string
  arqueos: Arqueo[]
  ventas: number
  propina: number
  cuentas: number
  medios: { metodo: MetodoPago; ventas: number; propinas: number; redondeo: number }[]
  canales: { canal: Canal; monto: number }[]
  propinas: { modo: 'comun' | 'individual'; personas: { nombre: string; monto: number }[] }
  descuentos: number
  anulados: { cantidad: number; monto: number }
  productos: { categoria: string; cantidad: number; monto: number; items: { nombre: string; cantidad: number; monto: number }[] }[]
  /** Los reportes anteriores a Delivery no traen lo que sigue. */
  envios?: number
  repartidores?: { nombre: string; entregas: number; efectivo: number; pago: number; diferencia: number }[]
  apps?: { nombre: string; pedidos: number; bruto: number; comision: number }[]
  contexto?: Contexto
  inventario: { insumos: number; bajos: PorReponer[]; criticos: PorReponer[]; porVencer: { nombre: string; cantidad: string; vence: string; dias: number }[] }
}

export interface MovimientoStock {
  id: string
  fecha: string
  insumoId: string
  bodegaId: string
  delta: number
  motivo: string
  usuarioId: string
  /** Conteo con más diferencia que la tolerada. */
  alerta?: true
}

export type TipoDocumento = 'factura' | 'exenta' | 'boleta' | 'guia' | 'otro'
export interface LineaCompra {
  id: string
  /** Como la llama el proveedor. */
  descripcion: string
  /** Vacío: no va a bodega (flete, aseo…). */
  insumoId: string
  /** Unidades del insumo que trae cada unidad facturada: 1 kg = 1000 g. */
  factor: number
  unidad: string
  facturado: number
  recibido: number
  /** Por unidad facturada. Neto en facturas; con impuestos en boletas. */
  precio: number
  /** AAAA-MM-DD */
  vence?: string
  /** El del insumo al confirmar, en %. */
  rendimiento: number
}
export interface Compra {
  id: string
  fecha: string
  usuarioId: string
  documento: TipoDocumento
  numero: string
  proveedor: string
  rut?: string
  /** AAAA-MM-DD */
  emitida: string
  origen: 'manual' | 'xml' | 'pdf' | 'foto'
  bodegaId: string
  lineas: LineaCompra[]
  /** Llegó menos de lo facturado. */
  incompleta: boolean
  /** Ya se recibió la nota de crédito. */
  reclamo?: { fecha: string; usuarioId: string }
  /** Líneas con vencimiento de las que ya no queda nada. */
  agotadas?: string[]
}

export type Clima = 'despejado' | 'nublado' | 'lluvia' | 'viento'
/** Lo que se anota de una jornada; «id» es su fecha, AAAA-MM-DD. */
export interface Dia {
  id: string
  clima?: Clima
  temperatura?: number
  /** Solo si se corrigió a mano lo que dice el calendario. */
  feriado?: boolean
  eventos: string[]
  usuarioId: string
}
export interface Contexto {
  clima?: Clima
  temperatura?: number
  feriado?: string
  pago?: string
  eventos: string[]
}

/** Todo lo que se persiste. Cada arreglo es una tabla del servidor. */
export interface Datos {
  config: Config
  perfiles: Perfil[]
  usuarios: Usuario[]
  turnos: Turno[]
  autorizaciones: Autorizacion[]
  bloqueos: Record<string, { fallos: number; hasta?: string }>
  estaciones: Estacion[]
  insumos: Insumo[]
  movimientosStock: MovimientoStock[]
  compras: Compra[]
  categorias: Categoria[]
  productos: Producto[]
  promociones: Promocion[]
  zonas: Zona[]
  mesas: Mesa[]
  reservas: Reserva[]
  cuentas: Cuenta[]
  comandas: Comanda[]
  cajas: Caja[]
  cierres: Cierre[]
  salidas: Salida[]
  dias: Dia[]
  contadores: { cuenta: number; comanda: number }
  vistaMesas: Record<string, 'cuadricula' | 'plano'>
}

import { conColores } from '../domain/colores'
import { crearLinea } from '../domain/cuenta'
import { consumoDe } from '../domain/stock'
import { cabeceraDe, nombresDe } from '../domain/ticket'
import type {
  Comanda, Componente, Cuenta, Datos, Insumo, Linea, Mesa, ModSeleccionado, Opcion, Paso, Permiso, Producto,
} from '../domain/types'
import { uid } from '../lib/id'
import { hashPin } from '../lib/sha256'

export const PIN_PRUEBA = '123456'

const TODOS: Permiso[] = [
  'mesas', 'venta_rapida', 'pedidos', 'cobrar', 'caja', 'produccion', 'reservas', 'promos', 'carta', 'inventario',
  'equipo', 'auditoria', 'configurar', 'aut_anular', 'aut_descuento', 'aut_consumo_personal', 'aut_editar_plano', 'aut_retiro',
]

const ZONAS = [{ id: 'salon', nombre: 'Salón' }, { id: 'terraza', nombre: 'Terraza' }, { id: 'bar', nombre: 'Bar' }]

const receta = (...r: [string, number][]) => r.map(([insumoId, cantidad]) => ({ insumoId, cantidad }))
const op = (id: string, nombre: string, precio = 0, insumoId?: string, cantidad?: number): Opcion => ({
  id, nombre, precio, insumoId, cantidad,
})

const terminoCarne = (): Paso => ({
  id: 'termino', titulo: 'Término de la carne', obligatorio: true, max: 1,
  opciones: [op('jugosa', 'Jugosa'), op('apunto', 'A punto'), op('trescuartos', 'Tres cuartos'), op('bien', 'Bien cocida')],
})
const mayonesa = (): Paso => ({
  id: 'mayo', titulo: 'Tipo de mayonesa', obligatorio: true, max: 1,
  opciones: [op('casera', 'Mayo casera', 0, 'mayonesa', 30), op('ajo', 'Mayo al ajo', 0, 'mayonesa', 30), op('vegana', 'Mayo vegana', 500), op('sin', 'Sin mayonesa')],
})
const extrasBurger = (): Paso => ({
  id: 'extras', titulo: 'Extras', obligatorio: false, max: 4,
  opciones: [
    op('queso', 'Queso cheddar', 1200, 'queso', 40), op('tocino', 'Tocino', 1500, 'tocino', 40),
    op('huevo', 'Huevo frito', 900, 'huevo', 1), op('carne', 'Doble carne', 3500, 'vacuno', 180),
  ],
})
const acompanamiento = (): Paso[] => [
  {
    id: 'acomp', titulo: 'Acompañamiento', obligatorio: true, max: 1,
    opciones: [op('papas', 'Papas fritas', 0, 'papas', 250), op('pure', 'Puré', 0, 'papas', 220), op('ensalada', 'Ensalada verde', 0, 'lechuga', 80), op('arroz', 'Arroz')],
  },
  {
    id: 'papas_tipo', titulo: '¿Cómo van las papas?', obligatorio: false, max: 1,
    dependeDe: { pasoId: 'acomp', opcionId: 'papas' },
    opciones: [op('clasicas', 'Clásicas'), op('merken', 'Con merkén', 300), op('cheddar', 'Con cheddar', 1500, 'queso', 40)],
  },
]
const leche = (): Paso => ({
  id: 'leche', titulo: 'Leche', obligatorio: true, max: 1,
  opciones: [op('entera', 'Leche entera', 0, 'leche', 180), op('descremada', 'Leche descremada', 0, 'leche', 180), op('avena', 'Leche de avena', 800, 'leche_avena', 180)],
})
const hielo = (componenteId?: string): Paso => ({
  id: 'hielo', titulo: 'Hielo', obligatorio: false, max: 1, componenteId,
  opciones: [op('normal', 'Con hielo'), op('poco', 'Poco hielo'), op('sin', 'Sin hielo')],
})

function productosBase(): Producto[] {
  const p = (
    id: string, nombre: string, categoriaId: string, precio: number,
    comp: string | Componente[], rec: ReturnType<typeof receta> = [], pasos: Paso[] = [], descripcion?: string,
  ): Producto => ({
    id, nombre, categoriaId, precio, descripcion, pasos, activo: true,
    componentes: typeof comp === 'string' ? [{ id: `${id}-1`, nombre, estacionId: comp, receta: rec }] : comp,
  })
  const combo = (id: string, partes: [string, string, ReturnType<typeof receta>][]): Componente[] =>
    partes.map(([nombre, estacionId, r], i) => ({ id: `${id}-${i + 1}`, nombre, estacionId, receta: r }))
  return [
    p('schop', 'Schop Kunstmann 500 cc', 'cervezas', 4500, 'alcohol', receta(['schop', 500])),
    p('austral', 'Austral Calafate', 'cervezas', 4200, 'alcohol', receta(['austral', 1])),
    p('corona', 'Corona', 'cervezas', 3900, 'alcohol', receta(['corona', 1])),
    p('pisco_sour', 'Pisco Sour', 'cocteles', 5500, 'alcohol', receta(['pisco', 90], ['limon', 30]), [
      { id: 'tamano', titulo: 'Tamaño', obligatorio: true, max: 1, opciones: [op('normal', 'Normal'), op('catedral', 'Catedral', 3000, 'pisco', 90)] },
    ]),
    p('mojito', 'Mojito', 'cocteles', 6200, 'alcohol', receta(['ron', 60], ['limon', 30]), [
      { id: 'sabor', titulo: 'Sabor', obligatorio: true, max: 1, opciones: [op('clasico', 'Clásico'), op('frambuesa', 'Frambuesa', 500), op('maracuya', 'Maracuyá', 500)] },
    ]),
    p('aperol', 'Aperol Spritz', 'cocteles', 6900, 'alcohol', receta(['aperol', 60], ['espumante', 90])),
    p('negroni', 'Negroni', 'cocteles', 7200, 'alcohol', receta(['gin', 30], ['aperol', 30])),
    p('combo_whisky', 'Whisky + Coca-Cola', 'combos', 7900, combo('combo_whisky', [
      ['Whisky 60 cc', 'alcohol', receta(['whisky', 60])], ['Lata Coca-Cola', 'sin_alcohol', receta(['lata_coca', 1])],
    ]), [], [hielo('combo_whisky-1')], 'El whisky sale de Barra Alcohol y la lata de Barra Sin Alcohol'),
    p('piscola', 'Piscola Alto del Carmen', 'combos', 6500, combo('piscola', [
      ['Pisco 90 cc', 'alcohol', receta(['pisco', 90])], ['Lata Coca-Cola', 'sin_alcohol', receta(['lata_coca', 1])],
    ]), [], [hielo('piscola-1')]),
    p('combo_burger', 'Hamburguesa + Schop', 'combos', 13900, combo('combo_burger', [
      ['Hamburguesa clásica', 'caliente', receta(['vacuno', 180], ['pan_burger', 1])], ['Schop 500 cc', 'alcohol', receta(['schop', 500])],
    ]), [], [{ ...terminoCarne(), componenteId: 'combo_burger-1' }, { ...mayonesa(), componenteId: 'combo_burger-1' }]),
    p('coca', 'Coca-Cola lata', 'bebidas', 2200, 'sin_alcohol', receta(['lata_coca', 1])),
    p('agua', 'Agua mineral', 'bebidas', 1900, 'sin_alcohol', receta(['agua', 1]), [
      { id: 'gas', titulo: 'Tipo', obligatorio: true, max: 1, opciones: [op('con', 'Con gas'), op('sin', 'Sin gas')] },
    ]),
    p('limonada', 'Limonada menta jengibre', 'bebidas', 3500, 'sin_alcohol', receta(['limon', 60])),
    p('espresso', 'Espresso', 'cafeteria', 2000, 'sin_alcohol', receta(['cafe', 18]), [
      { id: 'dosis', titulo: 'Tamaño', obligatorio: true, max: 1, opciones: [op('simple', 'Simple'), op('doble', 'Doble', 700, 'cafe', 18)] },
    ]),
    p('cappuccino', 'Cappuccino', 'cafeteria', 3200, 'sin_alcohol', receta(['cafe', 18]), [leche()]),
    p('te', 'Té de hojas', 'cafeteria', 2300, 'sin_alcohol'),
    p('burger_italiana', 'Hamburguesa Italiana', 'sandwich', 9800, 'caliente',
      receta(['vacuno', 180], ['pan_burger', 1], ['palta', 60], ['tomate', 50]),
      [terminoCarne(), mayonesa(), extrasBurger()], 'Palta, tomate y mayonesa en pan brioche'),
    p('lomito', 'Lomito Luco', 'sandwich', 9200, 'caliente', receta(['cerdo', 160], ['pan_burger', 1], ['queso', 60]), [mayonesa()]),
    p('papas_bravas', 'Papas bravas', 'picar', 6500, 'caliente', receta(['papas', 350])),
    p('chorrillana', 'Chorrillana para compartir', 'picar', 15900, 'caliente', receta(['papas', 600], ['vacuno', 300], ['huevo', 2])),
    p('empanaditas', 'Empanaditas de queso (6)', 'picar', 7200, 'caliente', receta(['queso', 150])),
    p('ceviche', 'Ceviche de reineta', 'picar', 11500, 'fria', receta(['reineta', 180], ['limon', 60])),
    p('tabla', 'Tabla de quesos y embutidos', 'picar', 17900, 'fria', receta(['queso', 200], ['tocino', 80])),
    p('lomo', 'Lomo vetado a la parrilla', 'fondos', 16900, 'caliente', receta(['vacuno', 350]), [terminoCarne(), ...acompanamiento()]),
    p('salmon', 'Salmón a la plancha', 'fondos', 15500, 'caliente', receta(['salmon', 220]), acompanamiento()),
    p('risotto', 'Risotto de champiñones', 'fondos', 12900, 'caliente', receta(['queso', 40])),
    p('cesar', 'Ensalada César con pollo', 'ensaladas', 9500, 'fria', receta(['lechuga', 150], ['pollo', 140], ['queso', 25])),
    p('mediterranea', 'Ensalada mediterránea', 'ensaladas', 8900, 'fria', receta(['lechuga', 120], ['tomate', 100], ['queso', 60])),
    p('cheesecake', 'Cheesecake de frambuesa', 'postres', 5200, 'pasteleria', receta(['cheesecake', 1])),
    p('volcan', 'Volcán de chocolate', 'postres', 5800, 'pasteleria', receta(['volcan', 1]), [
      { id: 'helado', titulo: '¿Con helado?', obligatorio: false, max: 1, opciones: [op('vainilla', 'Helado de vainilla', 1200), op('chocolate', 'Helado de chocolate', 1200)] },
    ]),
    p('leche_asada', 'Leche asada', 'postres', 3900, 'pasteleria', receta(['huevo', 1], ['leche', 150])),
  ]
}

const EXTRA: Record<string, Partial<Insumo>> = {
  palta: { rendimiento: 65, optimo: 4000, medidas: [{ id: 'cucharada', nombre: 'cucharada', cantidad: 20 }] }, tomate: { rendimiento: 90 }, lechuga: { rendimiento: 75 },
  salmon: { rendimiento: 85 }, vacuno: { rendimiento: 88 }, pisco: { medidas: [{ id: 'shot', nombre: 'shot', cantidad: 45 }] }, gin: { medidas: [{ id: 'shot', nombre: 'shot', cantidad: 45 }] },
}
const insumosBase = (): Insumo[] =>
  ([
    ['schop', 'Cerveza schop', 'ml', 3, 50000, 10000], ['austral', 'Austral Calafate botella', 'un', 1400, 48, 12],
    ['corona', 'Corona botella', 'un', 1100, 36, 12], ['pisco', 'Pisco', 'ml', 9, 6000, 1500],
    ['ron', 'Ron blanco', 'ml', 10, 3000, 750], ['gin', 'Gin', 'ml', 18, 1500, 500], ['whisky', 'Whisky', 'ml', 20, 2250, 750],
    ['aperol', 'Aperol', 'ml', 16, 1400, 700], ['espumante', 'Espumante', 'ml', 6, 4500, 1500],
    ['lata_coca', 'Coca-Cola lata', 'un', 650, 72, 24], ['agua', 'Agua mineral 500 cc', 'un', 450, 60, 20],
    ['limon', 'Jugo de limón', 'ml', 3, 5000, 1000], ['cafe', 'Café en grano', 'g', 18, 3000, 500],
    ['leche', 'Leche', 'ml', 1, 12000, 3000], ['leche_avena', 'Leche de avena', 'ml', 3, 2000, 1000],
    ['vacuno', 'Carne de vacuno', 'g', 11, 12000, 3000], ['cerdo', 'Lomo de cerdo', 'g', 7, 4000, 1000],
    ['pollo', 'Pechuga de pollo', 'g', 6, 4000, 1000], ['salmon', 'Salmón', 'g', 15, 0, 1000],
    ['reineta', 'Reineta', 'g', 12, 900, 1000], ['pan_burger', 'Pan brioche', 'un', 450, 40, 15],
    ['palta', 'Palta', 'g', 6, 3500, 1000], ['tomate', 'Tomate', 'g', 2, 6000, 1500], ['lechuga', 'Lechuga', 'g', 3, 3000, 800],
    ['papas', 'Papas', 'g', 1, 20000, 5000], ['queso', 'Queso', 'g', 9, 6000, 1500], ['tocino', 'Tocino y embutidos', 'g', 10, 2000, 500],
    ['huevo', 'Huevos', 'un', 220, 90, 30], ['mayonesa', 'Mayonesa casera', 'g', 4, 3000, 600],
    ['cheesecake', 'Porción de cheesecake', 'un', 1500, 3, 4], ['volcan', 'Volcán de chocolate', 'un', 1300, 12, 4],
  ] as [string, string, Insumo['unidad'], number, number, number][]).map(([id, nombre, unidad, costo, stock, minimo]) => ({
    id, nombre, unidad, costo, minimo, stock: { central: stock }, ...EXTRA[id],
  }))

function mesasBase(): Mesa[] {
  const m = (n: string, zonaId: string, capacidad: number, x: number, y: number, forma: Mesa['forma'] = 'cuadrada'): Mesa => ({
    id: `m-${n}`, nombre: /^\d/.test(n) ? `Mesa ${n}` : n, zonaId, capacidad, x, y, forma, mesas: forma === 'cuadrada' ? capacidad / 2 : 1,
  })
  return [
    m('1', 'salon', 2, 6, 10, 'redonda'), m('2', 'salon', 4, 28, 10), m('3', 'salon', 4, 50, 10), m('4', 'salon', 4, 72, 10),
    m('5', 'salon', 6, 6, 42), m('6', 'salon', 4, 28, 42), m('7', 'salon', 4, 50, 42), m('8', 'salon', 2, 72, 42, 'redonda'),
    m('9', 'salon', 8, 28, 72), m('10', 'salon', 4, 50, 72),
    m('11', 'terraza', 4, 8, 14), m('12', 'terraza', 4, 34, 14), m('13', 'terraza', 4, 60, 14), m('14', 'terraza', 6, 8, 56),
    m('15', 'terraza', 2, 34, 56, 'redonda'), m('16', 'terraza', 2, 60, 56, 'redonda'),
    m('Barra 1', 'bar', 1, 6, 20, 'barra'), m('Barra 2', 'bar', 1, 24, 20, 'barra'), m('Barra 3', 'bar', 1, 42, 20, 'barra'),
    m('Barra 4', 'bar', 1, 60, 20, 'barra'), m('Alta 1', 'bar', 4, 14, 58, 'redonda'), m('Alta 2', 'bar', 4, 50, 58, 'redonda'),
  ]
}

/** Estado inicial de demostración, con fechas relativas al momento en que se crea. */
export function datosDePrueba(ahora = new Date()): Datos {
  const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString()
  const productos = productosBase()
  const insumos = insumosBase()
  const usuario = (id: string, nombre: string, perfilId: string) => {
    const sal = uid()
    return { id, nombre, perfilId, sal, pinHash: hashPin(PIN_PRUEBA, sal), activo: true }
  }
  const mesas = mesasBase()
  const cuentas: Cuenta[] = []
  const comandas: Comanda[] = []

  const abrir = (
    mesaId: string, garzonId: string, nombres: string[], abierta: number, pedidos: [string, number | null, number, string[]?][],
    pedidoHace: number, estado: Cuenta['estado'] = 'abierta', itemsListos = true,
  ) => {
    const comensales = conColores(nombres.map((nombre) => ({ id: uid(), nombre })))
    const lineas: Linea[] = pedidos.map(([prodId, quien, cantidad, opciones = []]) => {
      const prod = productos.find((x) => x.id === prodId)!
      const mods: ModSeleccionado[] = prod.pasos.flatMap((paso) =>
        paso.opciones
          .filter((o) => opciones.includes(o.id))
          .map((o) => ({ pasoId: paso.id, titulo: paso.titulo, opcionId: o.id, nombre: o.nombre, precio: o.precio })))
      const l = crearLinea(prod, { comensalId: quien === null ? null : comensales[quien].id, cantidad, mods }, [], ahora)
      l.estado = 'comandada'
      l.enviadaEn = hace(pedidoHace)
      l.insumos = consumoDe(prod, mods, cantidad, 'unica')
      for (const c of l.insumos) insumos.find((i) => i.id === c.insumoId)!.stock.central -= c.cantidad
      return l
    })
    const c: Cuenta = {
      id: uid(), folio: cuentas.length + 1, canal: 'mesa', mesaId, garzonId, estado, comensales, lineas, pagos: [], padrinos: {},
      subgrupos: [], abiertaEn: hace(abierta), ultimoPedidoEn: hace(pedidoHace),
    }
    cuentas.push(c)
    const mesa = mesas.find((m) => m.id === mesaId)!
    comandas.push({
      id: uid(), numero: comandas.length + 1, cuentaId: c.id, canal: 'mesa',
      destino: mesa.nombre, garzonId, creadaEn: hace(pedidoHace), notas: {},
      cabecera: cabeceraDe(c, ZONAS.find((z) => z.id === mesa.zonaId)?.nombre, mesa.nombre),
      items: lineas.flatMap((l) => {
        const prod = productos.find((x) => x.id === l.productoId)!
        return prod.componentes.map((k) => ({
          id: uid(), lineaId: l.id, estacionId: k.estacionId, nombre: k.nombre, parteDe: prod.componentes.length > 1 ? prod.nombre : undefined,
          cantidad: l.cantidad, mods: l.mods.map((x) => x.nombre),
          comensal: comensales.find((x) => x.id === l.comensalId)?.nombre ?? 'Compartido', comensales: nombresDe(c, l),
          estado: itemsListos ? ('entregado' as const) : ('pendiente' as const),
        }))
      }),
    })
  }

  abrir('m-2', '#04', ['Cata', 'Pipe', 'Tía Nena'], 18, [
    ['chorrillana', null, 1], ['schop', 0, 1], ['pisco_sour', 1, 2, ['catedral']], ['limonada', 2, 1],
  ], 6, 'abierta', false)
  abrir('m-5', '#04', ['Jefe', 'Maca', 'Rulo', 'Sole'], 70, [
    ['tabla', null, 1], ['burger_italiana', 0, 1, ['apunto', 'casera', 'queso']], ['lomo', 1, 1, ['jugosa', 'papas', 'merken']],
    ['cesar', 2, 1], ['combo_whisky', 0, 2, ['normal']], ['schop', 3, 2],
  ], 34)
  abrir('m-13', '#05', ['Andrés', 'Ignacia'], 85, [
    ['ceviche', null, 1], ['aperol', 0, 2], ['mojito', 1, 1, ['frambuesa']], ['volcan', null, 1, ['vainilla']],
  ], 40, 'pidiendo_cuenta')
  abrir('m-Alta 1', '#05', ['Comensal 1', 'Comensal 2'], 12, [['piscola', 0, 1, ['normal']], ['corona', 1, 1]], 10, 'abierta', false)

  const enMinutos = (min: number) => {
    const d = new Date(ahora.getTime() + min * 60_000)
    d.setSeconds(0, 0)
    d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5)
    return d.toISOString()
  }

  return {
    config: {
      nombreLocal: 'La Esquina Restobar', tipo: 'restobar', aforoMaximo: 80,
      canales: { mesa: true, mostrador: true, delivery: true, retiro: true, habitacion: false },
      bodega: 'unica', stockCero: 'bloquear', apertura: 'comensales', propinas: 'individual', comprobantes: 'interno',
      horaCorte: '05:00', minutosAlerta: 25, reservaAntelacionMin: 45, reservaToleranciaMin: 30, propinaPct: 10, modoPruebas: true,
    },
    perfiles: [
      { id: 'garzon', nombre: 'Garzón', vistaSimple: true, permisos: ['mesas', 'reservas'] },
      { id: 'produccion', nombre: 'Barra/Cocina', vistaSimple: false, permisos: ['produccion'] },
      { id: 'repartidor', nombre: 'Repartidor', vistaSimple: false, permisos: ['reparto'] },
      { id: 'cajero', nombre: 'Cajero', vistaSimple: false, permisos: ['mesas', 'venta_rapida', 'pedidos', 'cobrar', 'caja', 'reservas'] },
      { id: 'encargado', nombre: 'Encargado/Supervisor', vistaSimple: false, permisos: TODOS.filter((p) => p !== 'configurar' && p !== 'equipo') },
      { id: 'admin', nombre: 'Administrador/Dueño', vistaSimple: false, permisos: [...TODOS] },
    ],
    usuarios: [
      usuario('#01', 'Rosa Fuentes', 'admin'), usuario('#02', 'Marcelo Díaz', 'encargado'), usuario('#03', 'Carolina Soto', 'cajero'),
      usuario('#04', 'Diego Muñoz', 'garzon'), usuario('#05', 'Valentina Rojas', 'garzon'), usuario('#06', 'Ignacio Pérez', 'produccion'),
    ],
    turnos: [], autorizaciones: [], bloqueos: {},
    estaciones: [
      { id: 'alcohol', nombre: 'Barra Alcohol' }, { id: 'sin_alcohol', nombre: 'Barra Sin Alcohol' },
      { id: 'caliente', nombre: 'Cocina Caliente' }, { id: 'fria', nombre: 'Cocina Fría' }, { id: 'pasteleria', nombre: 'Pastelería' },
    ],
    insumos, movimientosStock: [], compras: [], cierres: [], salidas: [], dias: [],
    categorias: [
      ['cervezas', 'Cervezas'], ['cocteles', 'Cócteles'], ['combos', 'Combos'], ['bebidas', 'Bebidas'], ['cafeteria', 'Cafetería'],
      ['picar', 'Para picar'], ['sandwich', 'Sándwiches'], ['fondos', 'Fondos'], ['ensaladas', 'Ensaladas'], ['postres', 'Postres'],
    ].map(([id, nombre]) => ({ id, nombre })),
    productos,
    promociones: [
      { id: 'hh', nombre: 'Happy Hour cócteles 2x1', tipo: '2x1', valor: 0, dias: [1, 2, 3, 4, 5, 6], desde: '17:00', hasta: '20:30', categoriaIds: ['cocteles'], productoIds: [], activa: true },
      { id: 'schopero', nombre: 'Schop del atardecer', tipo: 'precio_fijo', valor: 3200, dias: [0, 1, 2, 3, 4, 5, 6], desde: '17:00', hasta: '20:00', categoriaIds: [], productoIds: ['schop'], activa: true },
      { id: 'cafe', nombre: 'Café de la mañana −20%', tipo: 'porcentaje', valor: 20, dias: [1, 2, 3, 4, 5], desde: '08:00', hasta: '12:00', categoriaIds: ['cafeteria'], productoIds: [], activa: true },
    ],
    zonas: ZONAS.map((z) => ({ ...z })),
    mesas,
    reservas: [
      { id: uid(), nombre: 'Francisca Lagos', telefono: '+56 9 8765 4321', personas: 6, fechaHora: enMinutos(25), mesaIds: ['m-14'], nota: 'Cumpleaños, trae torta', estado: 'pendiente' },
      { id: uid(), nombre: 'Jorge Tapia', telefono: '+56 9 5555 1234', personas: 2, fechaHora: enMinutos(180), mesaIds: ['m-1'], estado: 'pendiente' },
    ],
    cuentas, comandas,
    cajas: [{ id: uid(), abiertaEn: hace(180), abiertaPor: '#03', inicial: 50000, movimientos: [] }],
    contadores: { cuenta: cuentas.length, comanda: comandas.length },
    vistaMesas: {},
  }
}

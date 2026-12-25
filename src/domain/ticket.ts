import { participantes } from './cuenta'
import type { Cabecera, Canal, Comanda, Cuenta, Estacion, ItemComanda, Linea, Usuario } from './types'

/** Columnas de una impresora térmica de 80 mm con la plantilla del local. */
export const ANCHO = 40
/** Columna donde empieza el comensal en cada plato. */
const COL_COMENSAL = 29
const COL_MITAD = 22

const SECTOR: Record<Canal, string> = {
  mesa: 'Salón', mostrador: 'Mostrador', delivery: 'Delivery', retiro: 'Retiro', habitacion: 'Habitación', app: 'App',
}
const sinMesa = (nombre: string) => nombre.replace(/^Mesa\s+/i, '')

export function cabeceraDe(c: Cuenta, sector?: string, nombreMesa?: string): Cabecera {
  if (c.canal === 'mesa') return { sector: sector ?? SECTOR.mesa, clave: 'MESA', valor: sinMesa(nombreMesa ?? '—') }
  if (c.canal === 'habitacion') return { sector: SECTOR.habitacion, clave: 'HAB.', valor: c.cliente?.habitacion ?? '—' }
  if (c.app) return { sector: c.app.nombre, clave: 'PEDIDO', valor: c.app.codigo || `#${c.folio}` }
  if (c.cliente?.nombre) return { sector: SECTOR[c.canal], clave: 'CLIENTE', valor: c.cliente.nombre }
  return { sector: SECTOR[c.canal], clave: c.canal === 'mostrador' ? 'VENTA' : 'PEDIDO', valor: `#${c.folio}` }
}

/** Nombres de quienes comparten o piden una línea. Fuera de las mesas no hay comensales. */
export function nombresDe(c: Cuenta, l: Linea): string[] {
  if (c.canal !== 'mesa') return []
  const ids = participantes(c, l)
  return c.comensales.filter((x) => ids.includes(x.id)).map((x) => x.nombre)
}

export interface PlatoTicket {
  item: ItemComanda
  numero: number
  mods: string[]
}
export interface Ticket {
  id: string
  numero: number
  area: string
  cabecera: Cabecera
  comensales: string[]
  garzon: string
  hora: string
  platos: PlatoTicket[]
  mensaje?: string
}

const enTitulo = (t: string) => t.split(' ').map((p) => p.charAt(0).toLocaleUpperCase('es') + p.slice(1)).join(' ')
const horaDe = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Lo que una estación debe ver de una comanda. Pantalla y papel usan estos mismos datos. */
export function ticketDe(k: Comanda, e: Estacion, usuarios: Usuario[]): Ticket {
  const items = k.items.filter((i) => i.estacionId === e.id)
  const u = usuarios.find((x) => x.id === k.garzonId)
  return {
    id: `${k.id}-${e.id}`,
    numero: k.numero,
    area: e.nombre.toLocaleUpperCase('es'),
    // Las comandas anteriores a esta versión no guardaban la cabecera.
    cabecera: k.cabecera ?? { sector: SECTOR[k.canal], clave: k.canal === 'mesa' ? 'MESA' : 'PEDIDO', valor: sinMesa(k.destino) },
    comensales: [...new Set(items.filter((i) => i.estado !== 'anulado').flatMap((i) => i.comensales ?? (i.comensal ? [i.comensal] : [])))],
    garzon: u ? `${u.nombre.split(' ')[0]} (${u.id})` : k.garzonId,
    hora: horaDe(k.creadaEn),
    platos: items.map((item, n) => ({ item, numero: n + 1, mods: item.mods.map(enTitulo) })),
    mensaje: k.notas[e.id] || undefined,
  }
}

/** Un ticket por cada estación con productos vigentes en la comanda. */
export const ticketsDe = (k: Comanda, estaciones: Estacion[], usuarios: Usuario[]): Ticket[] =>
  estaciones
    .filter((e) => k.items.some((i) => i.estacionId === e.id && i.estado !== 'anulado'))
    .map((e) => ticketDe(k, e, usuarios))

/** Corta por palabras sin pasarse del ancho; una palabra más larga que la línea se parte. */
export function cortar(texto: string, ancho: number): string[] {
  const out: string[] = []
  let linea = ''
  for (let p of texto.trim().split(/\s+/)) {
    if (linea && linea.length + 1 + p.length > ancho) { out.push(linea); linea = '' }
    while (p.length > ancho) { out.push(p.slice(0, ancho)); p = p.slice(ancho) }
    linea = linea ? `${linea} ${p}` : p
  }
  if (linea) out.push(linea)
  return out
}

export const conSangria = (texto: string, primera: string, resto = ' '.repeat(primera.length)) =>
  cortar(texto, ANCHO - primera.length).map((l, i) => (i ? resto : primera) + l)
export const centrar = (t: string) => ' '.repeat(Math.max(0, Math.ceil((ANCHO - t.length) / 2))) + t
/** Dos datos en una línea; si no caben, uno bajo el otro. */
const par = (a: string, b: string) =>
  a.length < COL_MITAD && COL_MITAD + 2 + b.length <= ANCHO ? [`${a.padEnd(COL_MITAD)}| ${b}`] : [...cortar(a, ANCHO), ...cortar(b, ANCHO)]

/** Comanda en texto plano de 40 columnas. Lo anulado no se imprime. */
export function textoTicket(t: Ticket): string {
  const doble = '='.repeat(ANCHO)
  const out = [
    doble,
    ...cortar(t.area, ANCHO - 8).map((l) => centrar(`*** ${l} ***`)),
    doble,
    ...par(`SECTOR: ${t.cabecera.sector}`, `${t.cabecera.clave}: ${t.cabecera.valor}`),
    ...(t.comensales.length ? cortar(`COMENSALES: ${t.comensales.join(', ')}`, ANCHO) : []),
    ...par(`GARZÓN: ${t.garzon}`, `HORA: ${t.hora}`),
    doble,
  ]
  const platos = t.platos.filter((p) => p.item.estado !== 'anulado')
  platos.forEach(({ item, mods }, n) => {
    if (n) out.push('-'.repeat(ANCHO))
    const marca = `[${n + 1}] `
    const nombre = conSangria(`${item.cantidad}x ${item.nombre}`, marca)
    const quien = item.comensal && `(${item.comensal})`
    const ultima = nombre[nombre.length - 1]
    if (!quien) out.push(...nombre)
    else if (ultima.length < COL_COMENSAL && COL_COMENSAL + quien.length <= ANCHO) out.push(...nombre.slice(0, -1), ultima.padEnd(COL_COMENSAL) + quien)
    else if (ultima.length + 1 + quien.length <= ANCHO) out.push(...nombre.slice(0, -1), ultima.padEnd(ANCHO - quien.length) + quien)
    else out.push(...nombre, ...cortar(quien, ANCHO - 4).map((l) => l.padStart(ANCHO)))
    if (item.parteDe) out.push(...conSangria(`(de ${item.parteDe})`, '    '))
    for (const m of mods) out.push(...conSangria(`[${m}]`, '    > ', '       '))
    if (item.nota) out.push('    *** NOTA ***', ...conSangria(item.nota, '    '))
  })
  out.push(doble)
  if (t.mensaje) out.push(...cortar(`>>> MENSAJE PARA ${t.area} <<<`, ANCHO), ...cortar(t.mensaje, ANCHO), doble)
  return out.join('\n')
}

import { normalizar } from '../lib/formato'
import type { TipoDocumento } from './types'

/** Lo que se alcanza a leer de un documento. Siempre pasa por revisión: aquí no se da nada por cierto. */
export interface Leido {
  documento?: TipoDocumento; numero?: string; proveedor?: string; rut?: string; emitida?: string
  lineas: { descripcion: string; unidad: string; cantidad: number; precio: number; dudosa?: boolean }[]
  avisos: string[]
}

const IVA = 1.19
export function rutValido(t: string): string | undefined {
  const x = t.replace(/[^\dkK]/g, '').toUpperCase()
  if (x.length < 8 || x.length > 9 || /K/.test(x.slice(0, -1))) return
  let [suma, m] = [0, 2]
  for (const d of [...x.slice(0, -1)].reverse()) { suma += Number(d) * m; m = m === 7 ? 2 : m + 1 }
  const dv = 11 - (suma % 11)
  if ((dv === 11 ? '0' : dv === 10 ? 'K' : String(dv)) !== x.at(-1)) return
  return `${Number(x.slice(0, -1)).toLocaleString('es-CL')}-${x.at(-1)}`
}

// ---------- Archivo XML del SII ----------
const entidades = (t: string) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (todo, h?: string, d?: string, n?: string) => {
  const c = h ? parseInt(h, 16) : d ? Number(d) : undefined
  return c !== undefined ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[n!.toLowerCase()] ?? todo
})
const campo = (x: string, ...n: string[]) => {
  for (const k of n) { const m = new RegExp(`<(?:\\w+:)?${k}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${k}>`).exec(x); if (m) return entidades(m[1]).trim() }
  return ''
}
const TIPOS: Record<string, TipoDocumento> = { 33: 'factura', 34: 'exenta', 39: 'boleta', 41: 'boleta', 46: 'factura', 52: 'guia' }

export function leerXml(xml: string): Leido | { error: string } {
  const doc = campo(xml, 'Documento') || (/<(?:\w+:)?Encabezado[\s>]/.test(xml) ? xml : '')
  if (!doc) return { error: 'Ese XML no es una factura electrónica.' }
  const tipo = campo(doc, 'TipoDTE')
  if (tipo === '61' || tipo === '56') return { error: `Es una nota de ${tipo === '61' ? 'crédito' : 'débito'}, no una compra.` }
  const emisor = campo(doc, 'Emisor')
  const documento = TIPOS[tipo] ?? 'otro'
  const conIva = documento === 'factura' && campo(doc, 'MntBruto') === '1'
  const lineas: Leido['lineas'] = []
  for (const m of doc.matchAll(/<(?:\w+:)?Detalle(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?Detalle>/g)) {
    const [cantidad, monto, precio] = [Number(campo(m[1], 'QtyItem')) || 1, Number(campo(m[1], 'MontoItem')) || 0, Number(campo(m[1], 'PrcItem')) || 0]
    // El monto de la línea ya trae sus descuentos.
    const unitario = monto > 0 ? monto / cantidad : precio
    lineas.push({ descripcion: campo(m[1], 'NmbItem').slice(0, 120), unidad: campo(m[1], 'UnmdItem').slice(0, 12), cantidad, precio: redondo(conIva && campo(m[1], 'IndExe') !== '1' ? unitario / IVA : unitario) })
  }
  return {
    documento, numero: campo(doc, 'Folio'), proveedor: campo(emisor, 'RznSoc', 'RznSocEmisor').slice(0, 80), rut: rutValido(campo(emisor, 'RUTEmisor')), emitida: fechaDe(campo(doc, 'FchEmis')), lineas,
    avisos: [
      ...(/<(?:\w+:)?DscRcgGlobal[\s>]/.test(doc) ? ['Trae un descuento o recargo a toda la factura que no está en los precios de cada línea: ajústalos si corresponde.'] : []),
      ...(xml.match(/<(?:\w+:)?Documento[\s>]/g) ?? []).length > 1 ? ['El archivo trae varios documentos y se leyó solo el primero.'] : [],
    ],
  }
}
const redondo = (n: number) => Math.round(n * 100) / 100

// ---------- Texto de un PDF o una foto ----------
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export function fechaDe(t: string): string | undefined {
  const armar = (a: string, m: number, d: string) => {
    const año = a.length === 2 ? 2000 + Number(a) : Number(a)
    const f = new Date(Date.UTC(año, m - 1, Number(d)))
    return año > 2000 && año < 2100 && f.getUTCMonth() === m - 1 && f.getUTCDate() === Number(d) ? f.toISOString().slice(0, 10) : undefined
  }
  let m = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(t)
  if (m) return armar(m[1], Number(m[2]), m[3])
  m = /\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})\b/.exec(t)
  if (m) return armar(m[3], Number(m[2]), m[1])
  m = /\b(\d{1,2})\s+(?:de\s+)?([a-z]{3,10})\.?\s+(?:del?\s+)?(20\d\d)\b/.exec(normalizar(t))
  const mes = m ? MESES.indexOf(m[2].replace(/^set/, 'sep').slice(0, 3)) : -1
  return m && mes >= 0 ? armar(m[3], mes + 1, m[1]) : undefined
}
/** «10.000» puede ser diez mil o diez coma cero: se prueban ambas y decide la multiplicación. */
function valores(t: string): number[] {
  const x = t.replace(/^\$/, '').replace(/[.,]$/, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) return [Number(x.replace(/\./g, '').replace(',', '.')), ...(/^\d+\.\d{3}$/.test(x) ? [Number(x)] : [])]
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(x)) return [Number(x.replace(/,/g, '')), ...(/^\d+,\d{3}$/.test(x) ? [Number(x.replace(',', '.'))] : [])]
  return /^\d+([.,]\d+)?$/.test(x) ? [Number(x.replace(',', '.'))] : []
}
const UNIDAD = /^(kgs?|kilos?|grs?|lts?|litros?|un|und|unid|unidad(?:es)?|uni|c\/u|cj|caja|cajas|bot|botella|pack|bolsa|saco|malla|mts?)\.?$/

function linea(fila: string, conTitulos: boolean): Leido['lineas'][number] | undefined {
  const partes = fila.replace(/[|[\]{}—_]/g, ' ').replace(/\$\s+(?=\d)/g, '$').split(/\s+/).filter((p) => p && p !== '$')
  const nums = partes.map((p, i) => ({ i, v: valores(p) })).filter((x) => x.v.length)
  if (nums.length < 2 || !/[a-záéíóúñ]{3}/i.test(fila)) return
  let mejor: { usa: number[]; cantidad: number; precio: number; dudosa?: boolean } | undefined
  busca: for (let k = nums.length - 1; k >= 2; k--)
    for (let j = k - 1; j >= 1; j--)
      for (let i = j - 1; i >= 0; i--)
        for (const t of nums[k].v) for (const b of nums[j].v) for (const a of nums[i].v) {
          if (!(a > 0 && b > 0 && t > 0) || Math.abs(a * b - t) > Math.max(2, t * 0.005)) continue
          // Cantidad × precio, en cualquier orden: la cantidad casi siempre es el número menor.
          const cantidad = Math.min(a, b)
          mejor = { usa: [nums[i].i, nums[j].i, nums[k].i], cantidad, precio: redondo(t / cantidad) }
          break busca
        }
  if (!mejor && conTitulos) {
    const [t, b, a] = [nums.at(-1)!, nums.at(-2)!, nums.at(-3)]
    const veces = t.v[0] / b.v[0]
    // La cantidad no se leyó, pero total ÷ precio da justo: es esa.
    if (b.v[0] >= 10 && veces >= 1 && veces < 1000 && Math.abs(veces - Math.round(veces)) < 0.002) mejor = { usa: [b.i, t.i], cantidad: Math.round(veces), precio: b.v[0], dudosa: true }
    else {
      const cantidad = Math.min(a?.v[0] ?? b.v[0], b.v[0])
      if (cantidad > 0 && cantidad < 10_000 && t.v[0] >= cantidad) mejor = { usa: [...(a ? [a.i] : []), b.i, t.i], cantidad, precio: redondo(t.v[0] / cantidad), dudosa: true }
    }
  }
  if (!mejor) return
  const resto = partes.filter((_, i) => !mejor!.usa.includes(i))
  const u = resto.findLastIndex((p) => UNIDAD.test(normalizar(p)))
  const unidad = u >= 0 && resto.length > 1 ? resto.splice(u, 1)[0] : ''
  // El código del proveedor no ayuda a reconocer el producto.
  while (resto.length > 1 && /^([\d.,-]+|(?=.*\d)[a-z\d-]{4,})$/i.test(resto[0]) && resto.slice(1).some((p) => /[a-záéíóúñ]{3}/i.test(p))) resto.shift()
  while (resto.length > 1 && /^([\d.,|-]+%?|%)$/.test(resto.at(-1)!)) resto.pop()
  const descripcion = resto.join(' ').slice(0, 120)
  return /[a-záéíóúñ]{2}/i.test(descripcion) ? { descripcion, unidad, cantidad: mejor.cantidad, precio: mejor.precio, dudosa: mejor.dudosa } : undefined
}

export function leerTexto(filas: string[]): Leido {
  const limpias = filas.map((f) => f.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const n = limpias.map(normalizar)
  const todo = n.join('\n')
  const out: Leido = { lineas: [], avisos: [] }
  out.documento = /nota de credito/.test(n.slice(0, 15).join(' ')) ? 'otro' : /guia de despacho/.test(todo) && !/factura/.test(n.slice(0, 12).join(' ')) ? 'guia' : /factura (no afecta|exenta|electronica exenta)/.test(todo) ? 'exenta' : /factura/.test(todo) ? 'factura' : /boleta/.test(todo) ? 'boleta' : undefined
  if (/nota de credito/.test(n.slice(0, 15).join(' '))) out.avisos.push('Parece una nota de crédito, no una compra. Revísalo antes de seguir.')
  for (const f of limpias) for (const m of f.matchAll(/\d{1,2}[.,]?\s?\d{3}[.,]?\s?\d{3}\s?[-–—]\s?[\dkK]\b/g)) out.rut ??= rutValido(m[0])
  out.numero = (/(?:\bn\s?[°ºo*"'.]{1,2}|\bnum(?:ero)?\.?|\bfolio)\s*:?\s*0*(\d{1,10})\b/.exec(n.filter((f) => !/orden|cuenta|telefono|fono|direccion|avda|calle/.test(f)).join('\n')) ?? [])[1]
  const conFecha = limpias.filter((f) => fechaDe(f))
  out.emitida = fechaDe(conFecha.find((f) => /emisi|fecha/i.test(f) && !/venc/i.test(f)) ?? conFecha.find((f) => !/venc/i.test(f)) ?? '')
  const cabecera = limpias.slice(0, 14).map((f) => f.replace(/\s*\b(R\.?\s?U\.?\s?T\b.*|(factura|boleta|gu[ií]a de despacho)\b.*)/i, '').trim()).filter((f) => /[a-záéíóúñ]{3}/i.test(f) && !/señor|cliente|^giro|fecha|direcci/i.test(f))
  out.proveedor = (cabecera.find((f) => /\b(s\.?a\.?|spa|ltda|limitada|e\.?i\.?r\.?l|comercial(izadora)?|distribuidora|sociedad|agr[ií]cola)\b/i.test(f)) ?? cabecera[0])?.slice(0, 80)

  const titulos = n.findIndex((f) => /(descripcion|detalle|producto|articulo)/.test(f) && /(cant|precio|p\.? ?unit|valor|total)/.test(f))
  const desde = titulos + 1
  const fin = n.findIndex((f, i) => i >= desde && (titulos >= 0 || i > 3) && /^(sub ?total|(monto|total|valor)? ?neto|(monto )?exento|i\.?v\.?a\b|total\b|son\b|timbre)/.test(f))
  for (const f of limpias.slice(desde, fin < 0 ? undefined : fin)) { const l = linea(f, titulos >= 0 && fin >= 0); if (l) out.lineas.push(l) }
  const neto = /(?:monto |total |valor )?neto\s*:?\s*\$?\s*([\d.,]+)/.exec(todo)
  const suma = out.lineas.reduce((a, l) => a + l.cantidad * l.precio, 0)
  const dice = neto && valores(neto[1])[0]
  if (out.lineas.length && dice && dice > 100 && Math.abs(suma - dice) > Math.max(10, dice * 0.01))
    out.avisos.push(`Las líneas suman $${Math.round(suma).toLocaleString('es-CL')} y el neto del documento dice $${Math.round(dice).toLocaleString('es-CL')}: puede faltar o sobrar algo.`)
  if (!out.lineas.length) out.avisos.push('No se reconocieron los productos. Agrégalos a mano o prueba con otra foto, de frente y con buena luz.')
  return out
}

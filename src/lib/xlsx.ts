import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** Lee y escribe lo justo de un .xlsx: hojas con texto y números. Nunca sale del equipo. */
export type Celda = string | number | null
export interface Hoja { nombre: string; filas: Celda[][]; anchos?: number[]; /** Celdas por llenar, en amarillo: «fila,columna» desde 0. */ porLlenar?: Set<string> }

const MAX = 40 * 1024 * 1024
const escapar = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const leerTexto = (t: string) => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (todo, hex: string, dec: string, n: string) => {
  const c = hex ? parseInt(hex, 16) : dec ? Number(dec) : undefined
  return c !== undefined ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[n] ?? todo
})
const letra = (n: number): string => (n >= 26 ? letra(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26))
const columna = (r: string) => [...r.replace(/\d/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1

export function escribirXlsx(hojas: Hoja[]): Uint8Array<ArrayBuffer> {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const P = 'http://schemas.openxmlformats.org/package/2006'
  const celda = (v: Celda, f: number, c: number, llenar?: boolean) => {
    const r = `r="${letra(c)}${f + 1}"${f === 0 ? ' s="1"' : llenar ? ' s="2"' : ''}`
    return v === null || v === '' ? (llenar ? `<c ${r}/>` : '') : typeof v === 'number' ? `<c ${r}><v>${v}</v></c>` : `<c ${r} t="inlineStr"><is><t xml:space="preserve">${escapar(v)}</t></is></c>`
  }
  const archivos: Record<string, string> = {
    '[Content_Types].xml': `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${escapar(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${P}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2B3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  }
  hojas.forEach((h, i) => {
    archivos[`xl/worksheets/sheet${i + 1}.xml`] = `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${h.anchos ? `<cols>${h.anchos.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${h.filas.map((f, y) => `<row r="${y + 1}">${f.map((v, x) => celda(v, y, x, h.porLlenar?.has(`${y},${x}`))).join('')}</row>`).join('')}</sheetData></worksheet>`
  })
  return zipSync(Object.fromEntries(Object.entries(archivos).map(([k, v]) => [k, strToU8(v)])))
}

const atributo = (t: string, n: string) => new RegExp(`\\s(?:\\w+:)?${n}="([^"]*)"`).exec(t)?.[1]
/** Cada etiqueta con ese nombre, con o sin prefijo: [atributos, contenido]. */
const etiquetas = (x: string, n: string): [string, string][] => [...x.matchAll(new RegExp(`<(?:\\w+:)?${n}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${n}>)`, 'g'))].map((m) => [m[1] ?? '', m[2] ?? ''])
const textoDe = (x: string) => etiquetas(x.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map(([, t]) => leerTexto(t)).join('')

export function leerXlsx(datos: Uint8Array): Hoja[] {
  let total = 0
  const z = unzipSync(datos, { filter: (f) => {
    if (!/^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(f.name)) return false
    total += f.originalSize
    if (total > MAX) throw new Error('demasiado grande')
    return true
  } })
  const leer = (n: string) => { const k = Object.keys(z).find((x) => x.toLowerCase() === n.toLowerCase()); return k ? strFromU8(z[k]) : '' }
  const rutas = new Map(etiquetas(leer('xl/_rels/workbook.xml.rels'), 'Relationship').map(([a]) => [atributo(a, 'Id'), atributo(a, 'Target') ?? '']))
  const compartidos = etiquetas(leer('xl/sharedStrings.xml'), 'si').map(([, x]) => textoDe(x))
  const hojas = etiquetas(leer('xl/workbook.xml'), 'sheet').map(([a]) => {
    const ruta = rutas.get(/\s\w+:id="([^"]*)"/.exec(a)?.[1]) ?? ''
    const filas: Celda[][] = []
    etiquetas(leer(ruta.startsWith('/') ? ruta.slice(1) : `xl/${ruta}`), 'row').forEach(([ra, contenido], i) => {
      const fila: Celda[] = []
      etiquetas(contenido, 'c').forEach(([ca, x], k) => {
        const [tipo, r] = [atributo(ca, 't'), atributo(ca, 'r')]
        const v = etiquetas(x, 'v')[0]?.[1]
        const valor = tipo === 'inlineStr' ? textoDe(x) : v === undefined ? null : tipo === 's' ? compartidos[Number(v)] ?? null : tipo === 'str' ? leerTexto(v) : tipo === 'e' ? '#ERROR' : tipo === 'b' ? (v === '1' ? 'Sí' : 'No') : Number(v)
        const col = r ? columna(r) : k
        if (col < 60) fila[col] = valor
      })
      const y = Number(atributo(ra, 'r') ?? i + 1) - 1
      if (y < 20_000) filas[y] = Array.from(fila, (c) => c ?? null)
    })
    return { nombre: leerTexto(atributo(a, 'name') ?? ''), filas: Array.from(filas, (f) => f ?? []) }
  })
  if (!hojas.length) throw new Error('sin hojas')
  return hojas
}

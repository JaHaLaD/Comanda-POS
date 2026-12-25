import { leerTexto, leerXml, type Leido } from '../domain/factura'
import type { Compra } from '../domain/types'
import { inclinacion, soloTexto, tinta } from '../lib/foto'
import { leerToken } from '../store/almacen'
import { LOCAL } from './modo'

/** Lee facturas: XML y PDF en este mismo equipo; las fotos, en el PC del local. Nada sale a internet. */

export type Lectura = { leido: Leido; origen: Compra['origen'] } | { error: string }
const ANCHO = 2200
const PAGINAS = 6
const A_MANO = 'Puedes ingresar los productos a mano.'

export async function leerFactura(archivos: File[]): Promise<Lectura> {
  try {
    const xml = archivos.find((f) => /xml/i.test(f.type) || /\.xml$/i.test(f.name))
    if (xml) {
      const b = await xml.arrayBuffer()
      // Los del SII vienen en ISO-8859-1.
      const cual = /encoding=["']([\w-]+)["']/i.exec(new TextDecoder('latin1').decode(b.slice(0, 200)))?.[1] ?? 'utf-8'
      const x = leerXml(new TextDecoder(cual).decode(b))
      return 'error' in x ? x : { leido: x, origen: 'xml' }
    }
    const filas: string[] = []
    let origen: Compra['origen'] = 'pdf'
    for (const f of archivos) {
      const esPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
      if (esPdf) {
        const x = await leerPdf(f)
        if (Array.isArray(x)) { filas.push(...x); continue }
        origen = 'foto'
        for (const imagen of x.imagenes) filas.push(...(await leerImagen(imagen)))
      } else {
        origen = 'foto'
        filas.push(...(await leerImagen(await createImageBitmap(f, { imageOrientation: 'from-image' }))))
      }
    }
    return { leido: leerTexto(filas), origen }
  } catch (e) {
    return { error: e instanceof Aviso ? e.message : `No se pudo leer ese archivo. ${A_MANO}` }
  }
}
class Aviso extends Error {}

/** Las filas del PDF, o sus páginas como imagen si es un escaneo. */
async function leerPdf(f: File): Promise<string[] | { imagenes: HTMLCanvasElement[] }> {
  const [pdf, trabajador] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  pdf.GlobalWorkerOptions.workerSrc = trabajador.default
  const tarea = pdf.getDocument({ data: await f.arrayBuffer(), disableFontFace: true, useWasm: false, wasmUrl: `${import.meta.env.BASE_URL}pdf/`, enableXfa: false, stopAtErrors: false })
  try {
    const doc = await tarea.promise
    const filas: string[] = []
    const n = Math.min(PAGINAS, doc.numPages)
    for (let i = 1; i <= n; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent()
      const trozos = items.flatMap((t) => ('str' in t && t.str.trim() ? [{ t: t.str, x: t.transform[4] as number, y: t.transform[5] as number, alto: Math.abs(t.transform[3] as number) || t.height || 8 }] : []))
        .sort((a, b) => b.y - a.y)
      // Misma altura, misma fila: cada celda de la tabla viene suelta.
      let fila: typeof trozos = []
      const cerrar = () => { if (fila.length) filas.push(fila.sort((a, b) => a.x - b.x).map((t) => t.t.trim()).join('  ')); fila = [] }
      for (const t of trozos) { if (fila.length && fila[0].y - t.y > Math.max(2, fila[0].alto * 0.5)) cerrar(); fila.push(t) }
      cerrar()
    }
    if (filas.join('').length > 80) return filas
    if (!LOCAL) throw new Aviso(`Ese PDF es una foto escaneada: solo se puede leer en la Comanda instalada en el PC del local. ${A_MANO}`)
    const imagenes: HTMLCanvasElement[] = []
    for (let i = 1; i <= n; i++) {
      const p = await doc.getPage(i)
      const vista = p.getViewport({ scale: ANCHO / p.getViewport({ scale: 1 }).width })
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(vista.width), height: Math.round(vista.height) })
      await p.render({ canvas, viewport: vista }).promise
      imagenes.push(canvas)
    }
    return { imagenes }
  } finally { void tarea.destroy() }
}

async function leerImagen(imagen: ImageBitmap | HTMLCanvasElement): Promise<string[]> {
  if (!LOCAL) throw new Aviso(`Las fotos solo se pueden leer en la Comanda instalada en el PC del local. ${A_MANO}`)
  const blob = await preparar(imagen)
  let r: Response
  try {
    r = await fetch('/api/leer_foto', { method: 'POST', headers: { 'Content-Type': 'image/png', 'X-Token': leerToken() ?? '' }, body: blob, signal: AbortSignal.timeout(120_000) })
  } catch { throw new Aviso(`No hay conexión con el PC del local. ${A_MANO}`) }
  const x = (await r.json().catch(() => ({}))) as { filas?: string[]; error?: string }
  if (!x.filas) throw new Aviso(x.error ?? `No se pudo leer la foto. ${A_MANO}`)
  return x.filas
}
/** Limpia la foto aquí mismo: viaja liviana y el PC la lee mejor. */
async function preparar(imagen: ImageBitmap | HTMLCanvasElement): Promise<Blob> {
  const escala = Math.min(ANCHO / imagen.width, 3600 / imagen.height)
  const [w, h] = [Math.round(imagen.width * escala), Math.round(imagen.height * escala)]
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.imageSmoothingQuality = 'high'
  const dibujar = (grados: number) => {
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#888'
    c.fillRect(0, 0, w, h)
    c.translate(w / 2, h / 2)
    c.rotate((-grados * Math.PI) / 180)
    c.drawImage(imagen, -w / 2, -h / 2, w, h)
    const { data } = c.getImageData(0, 0, w, h)
    const px = new Uint8Array(w * h)
    for (let i = 0; i < px.length; i++) px[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
    return tinta({ ancho: w, alto: h, px })
  }
  let t = dibujar(0)
  const grados = inclinacion(t, w, h)
  if (Math.abs(grados) >= 0.2) t = dibujar(grados)
  const limpia = soloTexto(t, w, h)
  const salida = c.createImageData(w, h)
  for (let i = 0; i < limpia.length; i++) { const v = limpia[i] ? 0 : 255; salida.data[i * 4] = salida.data[i * 4 + 1] = salida.data[i * 4 + 2] = v; salida.data[i * 4 + 3] = 255 }
  c.putImageData(salida, 0, 0)
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('sin imagen'))), 'image/png'))
}

import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { hostname, networkInterfaces } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import { FUNCIONES, type Local } from './nucleo'

/** Entrada por la red. Quien no tenga la llave de un equipo aprobado solo puede descargar la app y probar un código. */

const COOKIE = 'comanda_equipo'
const MAX_CUERPO = 4 * 1024 * 1024
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
}
const CABECERAS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

/** Intentos por dirección: frena a quien prueba códigos sin dejar afuera a los demás. */
function freno(max: number, cadaMs: number) {
  const veces = new Map<string, number[]>()
  return (quien: string): boolean => {
    const desde = Date.now() - cadaMs
    if (veces.size > 5000) for (const [k, v] of veces) if (!v.some((t) => t > desde)) veces.delete(k)
    const v = (veces.get(quien) ?? []).filter((t) => t > desde)
    veces.set(quien, v)
    if (v.length >= max) return false
    v.push(Date.now())
    return true
  }
}

export function crearServidor(local: Local, carpeta: string): Server & { cerrarTodo: () => Promise<void> } {
  const vivos = new Map<ServerResponse, string>()
  const codigosPorIp = freno(10, 10 * 60_000)
  const codigosEnTotal = freno(600, 10 * 60_000)
  let anunciada = local.rev()
  const anunciar = () => {
    const rev = local.rev()
    if (rev === anunciada) return
    anunciada = rev
    for (const r of vivos.keys()) r.write(`data: ${rev}\n\n`)
  }
  const latido = setInterval(() => { for (const r of vivos.keys()) r.write(': \n\n') }, 20_000).unref()

  const responder = (r: ServerResponse, estado: number, datos: object, mas: Record<string, string> = {}) => {
    r.writeHead(estado, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...mas })
    r.end(JSON.stringify(datos))
  }

  async function api(q: IncomingMessage, r: ServerResponse, ruta: string): Promise<void> {
    const llave = /(?:^|;\s*)comanda_equipo=([\w-]{43})(?:;|$)/.exec(q.headers.cookie ?? '')?.[1]
    const equipo = local.equipoDe(llave)
    const aprobado = typeof equipo === 'object'
    if (ruta === '/api/estado' && q.method === 'GET')
      return responder(r, 200, aprobado ? { aprobado, equipo: equipo.nombre, ...local.estado(), direcciones: direcciones(servidor) } : { aprobado, anulado: equipo === 'anulado' })

    if (ruta === '/api/vivo' && q.method === 'GET') {
      if (!aprobado) return responder(r, 401, { error: 'Equipo no autorizado.', codigo: 'equipo' })
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      r.write(`retry: 2000\ndata: ${local.rev()}\n\n`)
      vivos.set(r, equipo.id)
      r.on('close', () => vivos.delete(r))
      return
    }

    if (q.method !== 'POST') return responder(r, 404, { error: 'No existe.' })
    // Otra página abierta en el mismo celular no puede mandar órdenes a nombre del equipo.
    if (!mismoOrigen(q) || !/^application\/json\b/.test(q.headers['content-type'] ?? '')) return responder(r, 403, { error: 'Solicitud no permitida.' })

    if (ruta === '/api/aprobar') {
      if (!codigosPorIp(q.socket.remoteAddress ?? '') || !codigosEnTotal('todos')) return responder(r, 429, { error: 'Demasiados intentos. Espera unos minutos.' })
      const p = await cuerpo(q, 2048)
      const x = local.aprobar(p.codigo, p.nombre)
      if ('error' in x) return responder(r, 200, x)
      return responder(r, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=${x.llave}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000` })
    }

    if (!aprobado) return responder(r, 401, { error: 'Este equipo no está autorizado.', codigo: 'equipo', anulado: equipo === 'anulado' })
    const nombre = FUNCIONES.find((f) => ruta === `/api/${f}`)
    if (!nombre) return responder(r, 404, { error: 'No existe.' })
    const p = await cuerpo(q, MAX_CUERPO)
    const x = local[nombre](equipo, p) as object
    responder(r, 200, x)
    if (nombre === 'equipos_anular' && 'ok' in x) for (const [v, id] of vivos) if (id === p.p_id) v.end()
    anunciar()
  }

  async function archivo(q: IncomingMessage, r: ServerResponse, ruta: string): Promise<void> {
    if (q.method !== 'GET' && q.method !== 'HEAD') return responder(r, 405, { error: 'No permitido.' })
    const f = normalize(join(carpeta, ruta === '/' ? 'index.html' : ruta))
    if (!f.startsWith(normalize(carpeta) + sep) || !TIPOS[extname(f)]) return responder(r, 404, { error: 'No existe.' })
    const datos = await readFile(f).catch(() => undefined)
    if (!datos) return responder(r, 404, { error: 'No existe.' })
    r.writeHead(200, { ...CABECERAS, 'Content-Type': TIPOS[extname(f)], 'Cache-Control': ruta.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    r.end(q.method === 'HEAD' ? undefined : datos)
  }

  const servidor = createServer({ requestTimeout: 30_000, headersTimeout: 10_000, maxHeaderSize: 8192 }, (q, r) => {
    void (async () => {
      if (!anfitrionValido(q.headers.host)) return responder(r, 421, { error: 'Dirección no válida.' })
      let ruta: string
      try { ruta = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname) } catch { return responder(r, 400, { error: 'Dirección no válida.' }) }
      if (ruta.includes('\0')) return responder(r, 400, { error: 'Dirección no válida.' })
      await (ruta.startsWith('/api/') ? api(q, r, ruta) : archivo(q, r, ruta))
    })().catch((e: unknown) => {
      if (r.headersSent) return r.destroy()
      if (e instanceof Invalido) return responder(r, e.estado, { error: e.message }, { Connection: 'close' })
      console.error(new Date().toISOString(), 'Error interno:', e)
      responder(r, 500, { error: 'Error interno.' })
    })
  })
  return Object.assign(servidor, {
    cerrarTodo: () => new Promise<void>((ok) => {
      clearInterval(latido)
      for (const v of vivos.keys()) v.end()
      servidor.close(() => ok())
      servidor.closeAllConnections()
    }),
  })
}

/** Lo que hay que escribir en otro equipo del local para llegar aquí. */
export function direcciones(s: Server): string[] {
  const a = s.address()
  if (!a || typeof a === 'string' || a.address.startsWith('127.')) return []
  return Object.values(networkInterfaces()).flat().filter((x) => x && x.family === 'IPv4' && !x.internal).map((x) => `http://${x!.address}:${a.port}`)
}

class Invalido extends Error { constructor(public estado: number, m: string) { super(m) } }

async function cuerpo(q: IncomingMessage, max: number): Promise<Record<string, any>> {
  const partes: Buffer[] = []
  let n = 0
  for await (const x of q) {
    if ((n += (x as Buffer).length) > max) throw new Invalido(413, 'Envío demasiado grande.')
    partes.push(x as Buffer)
  }
  try {
    const p = JSON.parse(Buffer.concat(partes).toString('utf8'))
    if (typeof p === 'object' && p !== null && !Array.isArray(p)) return p
  } catch { /* se responde abajo */ }
  throw new Invalido(400, 'Envío no válido.')
}

/** Solo por IP, localhost o el nombre del PC: así un sitio de internet no puede apuntar su dominio a este servidor. */
function anfitrionValido(host: string | undefined): boolean {
  if (!host) return false
  const h = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase()
  const yo = hostname().toLowerCase()
  return h === 'localhost' || !!isIP(h) || h === yo || h === `${yo}.local`
}
function mismoOrigen(q: IncomingMessage): boolean {
  try { return new URL(q.headers.origin ?? '').host === q.headers.host } catch { return false }
}

import { readFile } from 'node:fs/promises'
import { createServer as crearHttps } from 'node:https'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { hostname } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import type { AppAndroid } from './apk'
import { ipsLocales, type Certificados } from './certificados'
import { paginaCerrada, paginaInstalar } from './instalar'
import { MAX_FOTO, type Lector } from './lector'
import type { Practica } from './practica'
import type { Respaldos } from './respaldos'
import { FUNCIONES, type Local } from './nucleo'

/** Entrada por la red. Quien no tenga la llave de un equipo aprobado solo puede descargar la app y probar un código. */

/** Con «__Host-» el navegador solo acepta y envía la llave por la conexión cifrada. */
const COOKIE = { cifrada: '__Host-comanda_equipo', pc: 'comanda_equipo' }
const MAX_CONEXIONES_POR_IP = 60
const MAX_VIVOS_POR_EQUIPO = 12
const MAX_ESCUCHAS_POR_EQUIPO = 3
const MAX_CUERPO = 4 * 1024 * 1024
const MAX_TRASPASO = 24 * 1024 * 1024
const MAX_RESPALDO = 512 * 1024 * 1024
const SOLO_DE_VERDAD = /^\/api\/(equipos_|respaldo_|traspasar$|empezar_de_cero$)/
const DE_RESPALDO = ['respaldo_estado', 'respaldo_clave', 'respaldo_ahora'] as const
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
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

export interface Servidor {
  /** Sin cifrar. La app solo se entrega a este mismo PC; a los demás, el certificado. */
  http: Server
  https: Server
  cambioLocal: () => void
  renovar: () => void
  cerrarTodo: () => Promise<void>
}
export function crearServidor(local: Local, carpeta: string, certificados: Certificados, respaldos: Respaldos, practica: Practica, lector: Lector, app: AppAndroid): Servidor {
  const vivos = new Map<ServerResponse, string>()
  /** Apps de Android esperando avisos, y lo último que se le mandó a cada una. */
  const escuchas = new Map<ServerResponse, { equipo: string; ultimo: string }>()
  const avisarApps = (cuales: Iterable<ServerResponse> = escuchas.keys()) => {
    for (const r of cuales) {
      const e = escuchas.get(r)!
      const m = JSON.stringify({ ...datos().avisosDe(e.equipo), practica: practica.activa() })
      if (m !== e.ultimo) { e.ultimo = m; r.write(`data: ${m}\n\n`) }
    }
  }
  const codigosPorIp = freno(10, 10 * 60_000)
  const codigosEnTotal = freno(600, 10 * 60_000)
  /** Los permisos de los equipos son siempre los del local de verdad; los datos, los que toquen. */
  const datos = () => practica.actual()
  let anunciada = datos().rev()
  const anunciar = () => {
    const rev = datos().rev()
    if (rev === anunciada) return
    anunciada = rev
    for (const r of vivos.keys()) r.write(`data: ${rev}\n\n`)
    avisarApps()
  }
  /** Cambió el local con el que se trabaja: cada equipo vuelve a preguntar cuál es. */
  const cambioLocal = () => {
    anunciada = datos().rev()
    for (const r of vivos.keys()) r.write('event: local\ndata: 1\n\n')
    avisarApps()
  }
  const latido = setInterval(() => { for (const r of [...vivos.keys(), ...escuchas.keys()]) r.write(': \n\n') }, 20_000).unref()
  // Los que dependen del reloj: «lleva 20 minutos sin pedir».
  const reloj = setInterval(() => { try { avisarApps() } catch (e) { console.error('Avisos:', e) } }, 5000).unref()

  const responder = (r: ServerResponse, estado: number, datos: object, mas: Record<string, string> = {}) => {
    r.writeHead(estado, { ...CABECERAS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...mas })
    r.end(JSON.stringify(datos))
  }

  async function api(q: IncomingMessage, r: ServerResponse, ruta: string, cifrada: boolean): Promise<void> {
    const galleta = cifrada ? COOKIE.cifrada : COOKIE.pc
    const valor = (q.headers.cookie ?? '').split(/;\s*/).find((x) => x.startsWith(`${galleta}=`))?.slice(galleta.length + 1)
    const llave = valor && /^[\w-]{43}$/.test(valor) ? valor : undefined
    const equipo = local.equipoDe(llave)
    const aprobado = typeof equipo === 'object'
    if (ruta === '/api/estado' && q.method === 'GET')
      return responder(r, 200, aprobado ? { aprobado, equipo: equipo.nombre, ...datos().estado(), practica: practica.activa(), direcciones: direcciones(http, https), huella: certificados.huella, app: app.hay() } : { aprobado, anulado: equipo === 'anulado', ...(!cifrada && local.sinEquipos() && { primero: true }) })

    if (ruta === '/api/vivo' && q.method === 'GET') {
      if (!aprobado) return responder(r, 401, { error: 'Equipo no autorizado.', codigo: 'equipo' })
      if ([...vivos.values()].filter((id) => id === equipo.id).length >= MAX_VIVOS_POR_EQUIPO) return responder(r, 429, { error: 'Demasiadas ventanas abiertas.' })
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      r.write(`retry: 2000\ndata: ${datos().rev()}\n\n`)
      vivos.set(r, equipo.id)
      r.on('close', () => vivos.delete(r))
      return
    }

    if (ruta === '/api/avisos' && q.method === 'GET') {
      if (!aprobado) return responder(r, 401, { error: 'Equipo no autorizado.', codigo: 'equipo' })
      if ([...escuchas.values()].filter((e) => e.equipo === equipo.id).length >= MAX_ESCUCHAS_POR_EQUIPO) return responder(r, 429, { error: 'Demasiadas conexiones.' })
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      escuchas.set(r, { equipo: equipo.id, ultimo: '' })
      r.on('close', () => escuchas.delete(r))
      return avisarApps([r])
    }
    if (ruta === '/api/comanda.apk' && q.method === 'GET') {
      if (!aprobado) return responder(r, 401, { error: 'Equipo no autorizado.', codigo: 'equipo' })
      const apk = await app.armar(direcciones(http, https).map((d) => d.app))
      if (!apk) return responder(r, 404, { error: 'Esta instalación no trae la app de Android.' })
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="Comanda.apk"', 'Cache-Control': 'no-store', 'Content-Length': apk.length })
      r.end(apk)
      return
    }

    if (q.method !== 'POST') return responder(r, 404, { error: 'No existe.' })
    // Otra página abierta en el mismo celular no puede mandar órdenes a nombre del equipo.
    if (ruta === '/api/restaurar' && mismoOrigen(q, cifrada) && q.headers['content-type'] === 'application/octet-stream') {
      if (!aprobado) return responder(r, 401, { error: 'Este equipo no está autorizado.', codigo: 'equipo' })
      if (local.estado().listo) return responder(r, 200, { error: 'Este servidor ya tiene un local. Un respaldo solo se carga en uno nuevo.' }, { Connection: 'close' })
      const x = respaldos.restaurar(equipo, await leer(q, MAX_RESPALDO), String(q.headers['x-clave'] ?? ''))
      responder(r, 200, x)
      return anunciar()
    }
    if (ruta === '/api/leer_foto' && mismoOrigen(q, cifrada) && /^image\/(png|jpeg)$/.test(q.headers['content-type'] ?? '')) {
      if (!aprobado) return responder(r, 401, { error: 'Este equipo no está autorizado.', codigo: 'equipo' }, { Connection: 'close' })
      if (!datos().permite(equipo, q.headers['x-token'], 'inventario', 'configurar')) return responder(r, 200, { error: 'Vuelve a entrar con tu PIN: hace falta permiso de inventario.', codigo: 'sesion' }, { Connection: 'close' })
      return responder(r, 200, await lector.leer(await leer(q, MAX_FOTO)))
    }
    if (!mismoOrigen(q, cifrada) || !/^application\/json\b/.test(q.headers['content-type'] ?? '')) return responder(r, 403, { error: 'Solicitud no permitida.' })

    if (ruta === '/api/aprobar') {
      if (!codigosPorIp(q.socket.remoteAddress ?? '') || !codigosEnTotal('todos')) return responder(r, 429, { error: 'Demasiados intentos. Espera unos minutos.' })
      const p = await cuerpo(q, 2048)
      const x = !cifrada && !p.codigo && local.sinEquipos() ? local.aprobarPrimero(p.nombre) : local.aprobar(p.codigo, p.nombre)
      if ('error' in x) return responder(r, 200, x)
      const nuevo = local.equipoDe(x.llave)
      if (typeof nuevo === 'object') practica.sumar(nuevo)
      return responder(r, 200, { ok: true }, { 'Set-Cookie': `${galleta}=${x.llave}; Path=/; HttpOnly; SameSite=Strict; Max-Age=34560000${cifrada ? '; Secure' : ''}` })
    }

    if (!aprobado) return responder(r, 401, { error: 'Este equipo no está autorizado.', codigo: 'equipo', anulado: equipo === 'anulado' })
    if (ruta === '/api/practica_iniciar' || ruta === '/api/practica_terminar') {
      const p = await cuerpo(q, 2048)
      const x = ruta.endsWith('iniciar') ? await practica.iniciar(equipo, p) : practica.terminar(equipo, p)
      responder(r, 200, x)
      if ('ok' in x) cambioLocal()
      return
    }
    if (practica.activa() && SOLO_DE_VERDAD.test(ruta)) return responder(r, 200, { error: 'No disponible en modo práctica. Termínalo primero.', codigo: 'practica' }, { Connection: 'close' })
    if (ruta === '/api/empezar_de_cero') {
      const x = await respaldos.empezarDeCero(equipo, await cuerpo(q, 2048))
      responder(r, 200, x)
      if ('ok' in x) cambioLocal()
      return
    }
    if (ruta === '/api/respaldo_descargar') {
      const x = await respaldos.descargar(equipo, await cuerpo(q, 2048))
      if ('error' in x) return responder(r, 200, x)
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': x.length })
      r.end(x)
      return
    }
    if (ruta === '/api/traspasar') {
      responder(r, 200, await respaldos.traspasar(equipo, await cuerpo(q, MAX_TRASPASO)))
      return anunciar()
    }
    const deRespaldo = DE_RESPALDO.find((f) => ruta === `/api/${f}`)
    if (deRespaldo) return responder(r, 200, await respaldos[deRespaldo](equipo, await cuerpo(q, 2048)))
    const nombre = FUNCIONES.find((f) => ruta === `/api/${f}`)
    if (!nombre) return responder(r, 404, { error: 'No existe.' })
    const p = await cuerpo(q, MAX_CUERPO)
    const ahora = datos()
    // Una venta de verdad que quedó pendiente no puede entrar en la práctica, ni al revés.
    if (nombre !== 'crear_local' && !(nombre === 'leer_equipo' && p.p_local === undefined) && p.p_local !== ahora.estado().local)
      return responder(r, 409, { error: 'Este equipo tiene los datos de otro momento. Se actualiza solo; si no, recarga la página.', codigo: 'local' })
    const x = await ahora[nombre](equipo, p) as object
    responder(r, 200, x)
    if (nombre === 'equipos_anular' && 'ok' in x) for (const [v, id] of [...vivos, ...[...escuchas].map(([v, e]) => [v, e.equipo] as const)]) if (id === p.p_id) v.end()
    anunciar()
    if (nombre === 'iniciar_turno' || nombre === 'cerrar_sesion') avisarApps()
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

  /** Sin cifrar y desde otro equipo: solo el certificado, y solo mientras un administrador está autorizando a alguien. */
  function instalar(q: IncomingMessage, r: ServerResponse, ruta: string): void {
    if (q.method !== 'GET') return responder(r, 403, { error: 'Usa la dirección cifrada.' })
    const abierto = local.hayCodigos()
    if (ruta === '/comanda.crt' && abierto) {
      r.writeHead(200, { ...CABECERAS, 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="comanda.crt"', 'Cache-Control': 'no-store' })
      r.end(certificados.autoridad)
      return
    }
    if (ruta !== '/') return responder(r, 404, { error: 'No existe.' })
    r.writeHead(200, { ...CABECERAS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    const ip = (q.socket.localAddress ?? '').replace(/^::ffff:/, '')
    r.end(abierto ? paginaInstalar(`https://${ip}:${puertoDe(https)}`, certificados.huella) : paginaCerrada())
  }

  const atender = (cifrada: boolean) => (q: IncomingMessage, r: ServerResponse) => {
    void (async () => {
      if (!anfitrionValido(q.headers.host)) return responder(r, 421, { error: 'Dirección no válida.' })
      let ruta: string
      try { ruta = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname) } catch { return responder(r, 400, { error: 'Dirección no válida.' }) }
      if (ruta.includes('\0')) return responder(r, 400, { error: 'Dirección no válida.' })
      if (!cifrada && !desdeEstePc(q)) return instalar(q, r, ruta)
      await (ruta.startsWith('/api/') ? api(q, r, ruta, cifrada) : archivo(q, r, ruta))
    })().catch((e: unknown) => {
      if (r.headersSent) return r.destroy()
      if (e instanceof Invalido) return responder(r, e.estado, { error: e.message }, { Connection: 'close' })
      console.error(new Date().toISOString(), 'Error interno:', e)
      responder(r, 500, { error: 'Error interno.' })
    })
  }
  const limites = { requestTimeout: 30_000, headersTimeout: 10_000, maxHeaderSize: 8192 }
  const http: Server = createServer(limites, atender(false))
  const https = crearHttps({ ...limites, ...certificados.sitio(), minVersion: 'TLSv1.2', handshakeTimeout: 10_000 }, atender(true))
  // Un solo equipo del wifi no puede acaparar el servidor.
  const porIp = new Map<string, number>()
  for (const s of [http, https]) {
    s.on('connection', (c) => {
      const ip = c.remoteAddress ?? ''
      const n = (porIp.get(ip) ?? 0) + 1
      if (n > MAX_CONEXIONES_POR_IP) return void c.destroy()
      porIp.set(ip, n)
      c.on('close', () => { const m = porIp.get(ip)! - 1; if (m) porIp.set(ip, m); else porIp.delete(ip) })
    })
  }
  return {
    http, https,
    cambioLocal,
    renovar: () => https.setSecureContext({ ...certificados.sitio(), minVersion: 'TLSv1.2' }),
    cerrarTodo: async () => {
      clearInterval(latido)
      clearInterval(reloj)
      for (const v of [...vivos.keys(), ...escuchas.keys()]) v.end()
      await Promise.all([http, https].map((s) => new Promise<void>((ok) => { s.close(() => ok()); s.closeAllConnections() })))
    },
  }
}

const esLocal = (ip: string | undefined) => !!ip && /^(::ffff:)?127\.|^::1$/.test(ip)
const desdeEstePc = (q: IncomingMessage) => esLocal(q.socket.remoteAddress) && esLocal(q.socket.localAddress)
const puertoDe = (s: { address: Server['address'] }) => { const a = s.address(); return a && typeof a === 'object' ? a.port : 0 }
export interface Direccion { instalar: string; app: string }
/** Lo que hay que abrir en otro equipo del local para llegar aquí. */
export function direcciones(http: Server, https: Pick<Server, 'address'>): Direccion[] {
  const a = https.address()
  if (!a || typeof a === 'string' || esLocal(a.address)) return []
  return ipsLocales().map((ip) => ({ instalar: `http://${ip}:${puertoDe(http)}`, app: `https://${ip}:${a.port}` }))
}

class Invalido extends Error { constructor(public estado: number, m: string) { super(m) } }

async function leer(q: IncomingMessage, max: number): Promise<Buffer> {
  const partes: Buffer[] = []
  let n = 0
  for await (const x of q) {
    if ((n += (x as Buffer).length) > max) throw new Invalido(413, 'Envío demasiado grande.')
    partes.push(x as Buffer)
  }
  return Buffer.concat(partes)
}
async function cuerpo(q: IncomingMessage, max: number): Promise<Record<string, any>> {
  const x = await leer(q, max)
  try {
    const p = JSON.parse(x.toString('utf8'))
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
function mismoOrigen(q: IncomingMessage, cifrada: boolean): boolean {
  try { return q.headers.origin === `${cifrada ? 'https' : 'http'}://${q.headers.host}` && !!q.headers.host } catch { return false }
}

// @vitest-environment node
/** Intentos de entrar desde el mismo wifi, contra el servidor de verdad. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { request, type IncomingMessage } from 'node:http'
import { request as cifrada } from 'node:https'
import type { AddressInfo } from 'node:net'
import { connect } from 'node:tls'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { abrirCertificados, type Certificados } from './certificados'
import { crearServidor } from './http'
import { abrirLocal, type Local } from './nucleo'
import { abrirPractica, type Practica } from './practica'
import { abrirRespaldos } from './respaldos'

let practica: Practica
let local: Local, s: ReturnType<typeof crearServidor>, U: string, H: string, c: Certificados, ca: string
beforeAll(async () => {
  c = await abrirCertificados(mkdtempSync(join(tmpdir(), 'comanda-')), () => ['192.168.1.20'])
  ca = `-----BEGIN CERTIFICATE-----\n${c.autoridad.toString('base64')}\n-----END CERTIFICATE-----\n`
})
beforeEach(async () => {
  const d = mkdtempSync(join(tmpdir(), 'comanda-'))
  writeFileSync(join(d, 'index.html'), 'app')
  local = abrirLocal(':memory:')
  practica = abrirPractica(local, join(d, 'practica.db'))
  s = crearServidor(local, d, c, abrirRespaldos(local, d), practica, { leer: async (b) => ({ filas: [`${b.length} bytes`] }), cerrar: async () => {} }, { hay: () => true, armar: async (d) => Buffer.from(d.join()) })
  await Promise.all([s.http, s.https].map((x) => new Promise<void>((ok) => x.listen(0, '127.0.0.1', ok))))
  U = `https://127.0.0.1:${(s.https.address() as AddressInfo).port}`
  H = `http://127.0.0.1:${(s.http.address() as AddressInfo).port}`
})
afterEach(async () => { vi.useRealTimers(); await s.cerrarTodo(); practica.cerrar(); local.cerrar() })

/** Como fetch, pero confiando solo en la autoridad del local. */
const pedir = (url: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) =>
  new Promise<{ status: number; headers: { get: (k: string) => string | null }; text: () => Promise<string>; json: () => Promise<any>; flujo: IncomingMessage }>((ok, mal) => {
    const q = (url.startsWith('https') ? cifrada : request)(url, { method: o.method, headers: o.headers, ca, agent: false } as object, (r: IncomingMessage) => {
      const todo = async () => { let t = ''; for await (const x of r) t += x; return t }
      ok({ status: r.statusCode!, headers: { get: (k) => (Array.isArray(r.headers[k]) ? r.headers[k][0] : (r.headers[k] as string)) ?? null }, text: todo, json: async () => JSON.parse(await todo()), flujo: r })
    })
    q.on('error', mal)
    q.end(o.body)
  })
const post = (ruta: string, datos: unknown, h: Record<string, string> = {}, base = U) =>
  pedir(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...h }, body: typeof datos === 'string' ? datos : JSON.stringify({ ...(!/aprobar|crear_local/.test(ruta) && { p_local: practica.actual().estado().local }), ...(datos as object) }) })
const aprobar = async (nombre = 'Caja') => {
  const r = await post('/api/aprobar', { codigo: local.nuevoCodigo().codigo, nombre })
  return r.headers.get('set-cookie')!.split(';')[0]
}
const crear = (cookie: string) => post('/api/crear_local', {
  p_perfiles: [{ id: 'admin', nombre: 'A', permisos: ['equipo', 'configurar', 'aut_anular'] }, { id: 'g', nombre: 'G', permisos: ['mesas'] }],
  p_usuarios: [{ id: '#01', nombre: 'Rosa', perfilId: 'admin', activo: true }, { id: '#02', nombre: 'Diego', perfilId: 'g', activo: true }],
  p_admin: '#01', p_pin: '739182', p_cambios: [],
}, { Cookie: cookie }).then((r) => r.json())
const entrar = async (Cookie: string, p_pin = '739182', p_usuario = '#01') => (await post('/api/iniciar_turno', { p_usuario, p_pin }, { Cookie })).json()

it('leer una factura exige equipo aprobado, PIN y permiso de inventario', async () => {
  const cookie = await aprobar()
  await crear(cookie)
  const foto = (h: Record<string, string>) => pedir(`${U}/api/leer_foto`, { method: 'POST', headers: { 'Content-Type': 'image/png', Origin: U, ...h }, body: 'foto' })
  const token = (await entrar(cookie)).token
  expect((await foto({ 'X-Token': token })).status).toBe(401)
  expect((await foto({ Cookie: cookie, 'X-Token': token, Origin: 'https://otro.cl' })).status).toBe(403)
  expect(await (await foto({ Cookie: cookie })).json()).toHaveProperty('codigo', 'sesion')
  expect(await (await foto({ Cookie: cookie, 'X-Token': token })).json()).toEqual({ filas: ['4 bytes'] })
})

it('un equipo sin aprobar no ve nada del local', async () => {
  await crear(await aprobar())
  expect(await (await pedir(`${U}/api/estado`)).json()).toEqual({ aprobado: false, anulado: false })
  expect((await pedir(`${U}/api/vivo`)).status).toBe(401)
  for (const f of ['leer_equipo', 'sincronizar', 'iniciar_turno', 'equipos_codigo', 'crear_local', 'cerrar', 'nuevoCodigo']) {
    const r = await post(`/api/${f}`, { p_usuario: '#01', p_pin: '739182' }, { Cookie: `__Host-comanda_equipo=${'a'.repeat(43)}` })
    expect(r.status).toBe(401)
    expect(await r.text()).not.toContain('Rosa')
  }
})

it('el código sirve una vez, vence, y adivinarlo se frena', async () => {
  const { codigo } = local.nuevoCodigo()
  expect(await (await post('/api/aprobar', { codigo: codigo.toLowerCase(), nombre: 'x' })).json()).toEqual({ ok: true })
  expect((await (await post('/api/aprobar', { codigo, nombre: 'x' })).json()).error).toMatch(/no es válido/)
  const viejo = local.nuevoCodigo().codigo
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 })
  expect(local.aprobar(viejo, 'x')).toHaveProperty('error')
  vi.useRealTimers()
  let ultimo = 200
  for (let i = 0; i < 10; i++) ultimo = (await post('/api/aprobar', { codigo: 'AAAABBBB', nombre: 'x' })).status
  expect(ultimo).toBe(429)
})

it('la llave va en una cookie que la página no puede leer', async () => {
  const r = await post('/api/aprobar', { codigo: local.nuevoCodigo().codigo, nombre: 'x' })
  expect(r.headers.get('set-cookie')).toMatch(/^__Host-comanda_equipo=.*Path=\/; HttpOnly; SameSite=Strict;.*; Secure$/)
  expect(JSON.stringify(await r.json())).toBe('{"ok":true}')
})

it('rechaza órdenes de otra página, dominios ajenos y rutas fuera de la app', async () => {
  const Cookie = await aprobar()
  expect((await post('/api/leer_equipo', {}, { Cookie, Origin: 'https://malo.cl' })).status).toBe(403)
  expect((await post('/api/leer_equipo', {}, { Cookie, 'Content-Type': 'text/plain' })).status).toBe(403)
  const crudo = (path: string, host: string) => new Promise<number>((ok) => cifrada(U, { path, headers: { host }, ca, agent: false, checkServerIdentity: () => undefined }, (r) => { r.resume(); ok(r.statusCode!) }).end())
  expect(await crudo('/', 'malo.cl')).toBe(421)
  expect(await crudo('/', new URL(U).host)).toBe(200)
  for (const p of ['/../nucleo.ts', '/..%2f..%2fetc%2fpasswd', '/%2e%2e/comanda.db', '/x%00.html', '/%']) expect(await crudo(p, new URL(U).host)).toBeGreaterThanOrEqual(400)
  expect((await post('/api/cerrar', {}, { Cookie })).status).toBe(404)
  expect((await post('/api/leer_equipo', 'x', { Cookie })).status).toBe(400)
  expect((await post('/api/leer_equipo', `{"x":"${'a'.repeat(5e6)}"}`, { Cookie }).catch(() => ({ status: 413 }))).status).toBe(413)
})

it('el PIN se bloquea y la sesión vale solo en su equipo', async () => {
  const [a, b] = [await aprobar('A'), await aprobar('B')]
  await crear(a)
  expect((await crear(b)).error).toMatch(/ya estaba creado/)
  const { token } = await entrar(a)
  const listar = async (Cookie: string, p_token: unknown) => (await post('/api/equipos_listar', { p_token }, { Cookie })).json()
  expect((await listar(a, token)).equipos).toHaveLength(2)
  expect((await listar(b, token)).codigo).toBe('sesion')
  expect((await listar(a, { x: 1 })).codigo).toBe('sesion')
  for (let i = 0; i < 4; i++) expect((await entrar(b, '000000')).error).toMatch(/Queda/)
  expect((await entrar(b, '000000')).error).toMatch(/Espera 30 s/)
  expect((await entrar(b)).error).toMatch(/Espera/)
})

it('quien no es administrador no gestiona equipos ni personas', async () => {
  const a = await aprobar()
  await crear(a)
  const { token: p_token } = await entrar(a)
  await post('/api/guardar_usuario', { p_token, p_usuario: { id: '#02', nombre: 'Diego', perfilId: 'g' }, p_pin: '482915' }, { Cookie: a })
  const { token: t2 } = await entrar(a, '482915', '#02')
  for (const [f, x] of [['equipos_listar', {}], ['equipos_codigo', {}], ['equipos_anular', { p_id: 'x' }], ['guardar_usuario', { p_usuario: { id: '#02', nombre: 'D', perfilId: 'admin' } }], ['guardar_perfil', { p_perfil: { id: 'g', nombre: 'G', permisos: ['equipo'] } }]] as const)
    expect((await (await post(`/api/${f}`, { p_token: t2, ...x }, { Cookie: a })).json()).error).toMatch(/no puede gestionar/)
})

it('quitar un equipo lo corta de inmediato, también en vivo', async () => {
  const [a, b] = [await aprobar('A'), await aprobar('B')]
  await crear(a)
  const { token: p_token } = await entrar(a)
  const vivo = await pedir(`${U}/api/vivo`, { headers: { Cookie: b } })
  const fin = new Promise((ok) => vivo.flujo.on('end', ok))
  vivo.flujo.resume()
  const { equipos } = await (await post('/api/equipos_listar', { p_token }, { Cookie: a })).json()
  const p_id = equipos.find((e: { nombre: string }) => e.nombre === 'B').id
  expect(await (await post('/api/equipos_anular', { p_token, p_id }, { Cookie: a })).json()).toEqual({ ok: true })
  await fin
  expect((await post('/api/leer_equipo', {}, { Cookie: b })).status).toBe(401)
  expect(await (await pedir(`${U}/api/estado`, { headers: { Cookie: b } })).json()).toEqual({ aprobado: false, anulado: true })
})

it('la llave de la conexión cifrada no sirve sin cifrar', async () => {
  const cookie = await aprobar()
  const valor = cookie.split('=')[1]
  expect((await post('/api/leer_equipo', {}, { Cookie: cookie }, H)).status).toBe(401)
  // Tampoco al revés: una página sin cifrar no puede plantar su propia llave.
  expect((await post('/api/leer_equipo', {}, { Cookie: `comanda_equipo=${valor}` })).status).toBe(401)
})

it('sin cifrar, otro equipo solo recibe el certificado y solo mientras se autoriza a alguien', async () => {
  // Se simula otro equipo: la conexión llega desde una dirección de la red.
  s.http.prependListener('connection', (x) => { Object.defineProperty(x, 'remoteAddress', { value: '192.168.1.66' }) })
  expect(await (await pedir(`${H}/`)).text()).toContain('Pide que te autoricen')
  expect((await pedir(`${H}/comanda.crt`)).status).toBe(404)
  local.nuevoCodigo()
  const p = await (await pedir(`${H}/`)).text()
  expect(p).toContain('Descargar certificado')
  expect(p).toContain(c.huella)
  expect((await pedir(`${H}/comanda.crt`)).headers.get('content-type')).toBe('application/x-x509-ca-cert')
  for (const r of ['/api/estado', '/index.html', '/assets/x.js']) expect((await pedir(H + r)).status).toBe(404)
  expect((await post('/api/aprobar', { codigo: local.nuevoCodigo().codigo, nombre: 'x' }, {}, H)).status).toBe(403)
})

it('quien no tiene el certificado del local lo nota, y no se aceptan cifrados viejos', async () => {
  const puerto = (s.https.address() as AddressInfo).port
  const probar = (o: object) => new Promise<string>((ok) => { const x = connect({ port: puerto, host: '127.0.0.1', ...o }, () => { ok('entra'); x.destroy() }); x.on('error', (e: NodeJS.ErrnoException) => ok(e.code ?? 'error')) })
  expect(await probar({ ca })).toBe('entra')
  expect(await probar({})).not.toBe('entra')
  expect(await probar({ ca, minVersion: 'TLSv1', maxVersion: 'TLSv1.1' })).not.toBe('entra')
  const otro = await abrirCertificados(mkdtempSync(join(tmpdir(), 'comanda-')))
  expect(otro.huella).not.toBe(c.huella)
})

it('el registro muestra los intentos solo a quien administra, y avisa una vez', async () => {
  const a = await aprobar()
  await crear(a)
  await post('/api/aprobar', { codigo: 'AAAABBBB', nombre: 'Intruso' })
  for (let i = 0; i < 5; i++) await entrar(a, '000000')
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 })
  const { token: p_token } = await entrar(a)
  const sinc = async () => (await post('/api/sincronizar', { p_movimientos: [], p_cursor: 0, p_token }, { Cookie: a })).json()
  expect((await sinc()).alertas).toBe(2)
  const { registro } = await (await post('/api/registro_listar', { p_token }, { Cookie: a })).json()
  expect(registro.map((x: { tipo: string }) => x.tipo)).toEqual(expect.arrayContaining(['codigo_rechazado', 'pin_bloqueado', 'pin_rechazado', 'ingreso', 'local_creado', 'equipo_aprobado']))
  expect(JSON.stringify(registro)).not.toMatch(/000000|739182/)
  await post('/api/registro_visto', { p_token, p_id: registro[0].id }, { Cookie: a })
  expect((await sinc()).alertas).toBe(0)
  expect((await (await post('/api/registro_listar', { p_token: 'x' }, { Cookie: a })).json()).codigo).toBe('sesion')
})

it('en práctica todos trabajan en la copia, y nada de verdad entra en ella ni al revés', async () => {
  const a = await aprobar(), b = await aprobar('Celular')
  await crear(a)
  const deVerdad = local.estado().local
  const venta = (id: string, p_local: string) => post('/api/sincronizar', { p_local, p_cursor: 0, p_movimientos: [{ id, fecha: 'x', usuarioId: '#01', cambios: [{ t: 'cuentas', id, op: 'alta', v: { id, folio: 1, estado: 'abierta', lineas: [], pagos: [], comensales: [], garzonId: '#01' } }] }] }, { Cookie: b })
  const { token: p_token } = await entrar(a)
  await entrar(b)
  const { flujo } = await pedir(`${U}/api/vivo`, { headers: { Cookie: b } })
  let oido = ''
  flujo.on('data', (x: Buffer) => { oido += x })
  expect((await post('/api/practica_iniciar', { p_token: 'x' }, { Cookie: a }).then((r) => r.json())).codigo).toBe('sesion')
  expect(await (await post('/api/practica_iniciar', { p_token }, { Cookie: a })).json()).toEqual({ ok: true })
  await vi.waitFor(() => expect(oido).toContain('event: local'))
  const e = await (await pedir(`${U}/api/estado`, { headers: { Cookie: b } })).json()
  expect(e).toMatchObject({ practica: true, listo: true })
  expect(e.local).not.toBe(deVerdad)
  expect((await venta('v1', deVerdad)).status).toBe(409)
  expect((await post('/api/sincronizar', { p_local: undefined, p_cursor: 0, p_movimientos: [] }, { Cookie: b })).status).toBe(409)
  const { token: t2 } = await entrar(b)
  expect((await (await venta('p1', e.local)).json()).rechazos).toEqual([])
  for (const f of ['equipos_codigo', 'respaldo_clave', 'respaldo_descargar', 'traspasar', 'empezar_de_cero']) expect((await (await post(`/api/${f}`, { p_token: t2 }, { Cookie: b })).json()).codigo).toBe('practica')
  expect(await (await post('/api/practica_terminar', { p_token: t2 }, { Cookie: b })).json()).toEqual({ ok: true })
  expect((await venta('p2', e.local)).status).toBe(409)
  const x = await (await venta('v1', deVerdad)).json()
  expect(x.filas.filter((f: { t: string }) => f.t === 'cuentas').map((f: { id: string }) => f.id)).toEqual(['v1'])
  flujo.destroy()
})

it('los avisos llegan a la app del garzón aunque bloquee, y se cortan al terminar el turno o quitar el equipo', async () => {
  const admin = await aprobar()
  await crear(admin)
  const { token: jefe } = await entrar(admin)
  await post('/api/guardar_usuario', { p_token: jefe, p_usuario: { id: '#02', nombre: 'Diego', perfilId: 'g', activo: true }, p_pin: '482915' }, { Cookie: admin })
  const celular = await aprobar('Celular')
  const { token } = await entrar(celular, '482915', '#02')
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const cambios = [
    { t: 'config', id: 'config', op: 'alta', v: { minutosAlerta: 20 } },
    { t: 'cuentas', id: 'c1', op: 'alta', v: { id: 'c1', folio: 7, canal: 'mesa', garzonId: '#02', estado: 'abierta', comensales: [], lineas: [], pagos: [], padrinos: {}, subgrupos: [], abiertaEn: hace(11) } },
  ]
  expect((await pedir(`${U}/api/avisos`)).status).toBe(401)
  expect((await pedir(`${U}/api/comanda.apk`)).status).toBe(401)
  const r = await pedir(`${U}/api/avisos`, { headers: { Cookie: celular } })
  expect(r.headers.get('content-type')).toBe('text/event-stream')
  let texto = ''
  let cerrado = false
  r.flujo.setEncoding('utf8').on('data', (x: string) => { texto += x }).on('close', () => { cerrado = true })
  const ultimo = () => JSON.parse(texto.trim().split('\n').filter((l) => l.startsWith('data: ')).at(-1)!.slice(6))
  await vi.waitFor(() => expect(ultimo()).toEqual({ usuario: 'Diego', avisos: [], practica: false }))
  for (const c of cambios) {
    const x = await (await post('/api/sincronizar', { p_movimientos: [{ id: `m-${c.id}`, fecha: hace(0), usuarioId: '#01', cambios: [c] }], p_cursor: 0, p_token: jefe }, { Cookie: admin })).json()
    if (c.t === 'config') expect(x.rechazos).toEqual([])
  }
  // Quien administra en esta prueba no toma pedidos: la mesa la abre el garzón.
  const x = await (await post('/api/sincronizar', { p_movimientos: [{ id: 'm-garzon', fecha: hace(0), usuarioId: '#02', cambios: [cambios[1]] }], p_cursor: 0, p_token: token }, { Cookie: celular })).json()
  expect(x.rechazos).toEqual([])
  await vi.waitFor(() => expect(ultimo().avisos).toMatchObject([{ tipo: 'sin_pedido', ruta: 'cuenta/c1' }]))
  await post('/api/cerrar_sesion', { p_token: token }, { Cookie: celular })
  await new Promise((ok) => setTimeout(ok, 100))
  expect(ultimo().usuario).toBe('Diego')
  const { token: otro } = await entrar(celular, '482915', '#02')
  await post('/api/cerrar_sesion', { p_token: otro, p_terminar: true }, { Cookie: celular })
  await vi.waitFor(() => expect(ultimo()).toMatchObject({ usuario: null, avisos: [] }))
  const id = (await (await post('/api/equipos_listar', { p_token: jefe }, { Cookie: admin })).json()).equipos.find((e: { nombre: string }) => e.nombre === 'Celular').id
  await post('/api/equipos_anular', { p_token: jefe, p_id: id }, { Cookie: admin })
  await vi.waitFor(() => expect(cerrado).toBe(true))
})

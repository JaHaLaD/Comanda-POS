// @vitest-environment node
/** Intentos de entrar desde el mismo wifi, contra el servidor de verdad. */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { crearServidor } from './http'
import { abrirLocal, type Local } from './nucleo'

let local: Local, s: ReturnType<typeof crearServidor>, U: string
beforeEach(async () => {
  const d = mkdtempSync(join(tmpdir(), 'comanda-'))
  writeFileSync(join(d, 'index.html'), 'app')
  local = abrirLocal(':memory:')
  s = crearServidor(local, d)
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  U = `http://127.0.0.1:${(s.address() as AddressInfo).port}`
})
afterEach(async () => { vi.useRealTimers(); await s.cerrarTodo(); local.cerrar() })

const post = (ruta: string, datos: unknown, h: Record<string, string> = {}) =>
  fetch(U + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: U, ...h }, body: typeof datos === 'string' ? datos : JSON.stringify(datos) })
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

it('un equipo sin aprobar no ve nada del local', async () => {
  await crear(await aprobar())
  expect(await (await fetch(`${U}/api/estado`)).json()).toEqual({ aprobado: false, anulado: false })
  expect((await fetch(`${U}/api/vivo`)).status).toBe(401)
  for (const f of ['leer_equipo', 'sincronizar', 'iniciar_turno', 'equipos_codigo', 'crear_local', 'cerrar', 'nuevoCodigo']) {
    const r = await post(`/api/${f}`, { p_usuario: '#01', p_pin: '739182' }, { Cookie: `comanda_equipo=${'a'.repeat(43)}` })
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
  expect(r.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/)
  expect(JSON.stringify(await r.json())).toBe('{"ok":true}')
})

it('rechaza órdenes de otra página, dominios ajenos y rutas fuera de la app', async () => {
  const Cookie = await aprobar()
  expect((await post('/api/leer_equipo', {}, { Cookie, Origin: 'http://malo.cl' })).status).toBe(403)
  expect((await post('/api/leer_equipo', {}, { Cookie, 'Content-Type': 'text/plain' })).status).toBe(403)
  const crudo = (path: string, host: string) => new Promise<number>((ok) => request(U, { path, headers: { host } }, (r) => { r.resume(); ok(r.statusCode!) }).end())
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
  const vivo = await fetch(`${U}/api/vivo`, { headers: { Cookie: b } })
  const lector = vivo.body!.getReader()
  await lector.read()
  const { equipos } = await (await post('/api/equipos_listar', { p_token }, { Cookie: a })).json()
  const p_id = equipos.find((e: { nombre: string }) => e.nombre === 'B').id
  expect(await (await post('/api/equipos_anular', { p_token, p_id }, { Cookie: a })).json()).toEqual({ ok: true })
  while (!(await lector.read()).done);
  expect((await post('/api/leer_equipo', {}, { Cookie: b })).status).toBe(401)
  expect(await (await fetch(`${U}/api/estado`, { headers: { Cookie: b } })).json()).toEqual({ aprobado: false, anulado: true })
})

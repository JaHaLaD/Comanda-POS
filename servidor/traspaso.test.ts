// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, it } from 'vitest'
import { cargaInicial } from '../src/domain/movimientos'
import { conPlantilla } from '../src/domain/plantillas'
import { leerArchivo, paraTraspasar } from '../src/domain/traspaso'
import type { Datos } from '../src/domain/types'
import { datosDePrueba } from '../src/store/seed'
import { sinVentas } from '../src/store/sinc'
import type { Base } from '../src/store/base'
import { abrirLocal, type Equipo, type Local } from './nucleo'
import { abrirRespaldos, descifrar } from './respaldos'

let local: Local, equipo: Equipo, carpeta: string, token: string
let r: ReturnType<typeof abrirRespaldos>
const base = datosDePrueba()
/** Lo que descarga un equipo vinculado a la versión anterior: sin PIN y con nombres reales. */
const archivo = (): Datos => {
  const d = datosDePrueba()
  const nombres: Record<string, string> = { '#01': 'Dueña', '#02': 'Nico', '#04': 'Pedro' }
  d.usuarios = d.usuarios.map((u) => ({ ...u, nombre: nombres[u.id] ?? u.nombre, pinHash: '', sal: '' }))
  d.config.nombreLocal = 'Mi Bar'
  d.productos = d.productos.slice(0, 5)
  const vieja = d.cuentas[0]
  Object.assign(vieja, { estado: 'cerrada', cerradaEn: '2026-01-02T03:00:00.000Z', garzonId: '#04' })
  for (const c of d.cuentas.slice(1)) Object.assign(c, { estado: 'cerrada', cerradaEn: new Date().toISOString() })
  return d
}
const traer = async (d: Datos, ventas: boolean, mas: object = {}) => (await r.traspasar(equipo, { ...JSON.parse(JSON.stringify(paraTraspasar(d, ventas))), p_token: token, ...mas })) as { ok?: true; error?: string; codigo?: string; sinPin: string[]; copia: string }
const todo = () => { const x = local.sincronizar(equipo, { p_movimientos: [], p_cursor: 0 }); if ('error' in x) throw new Error(x.error); return x.filas }
const vivas = (t: string) => todo().filter((f) => f.t === t && !f.borrado).map((f) => f.datos as Record<string, any>)
const personas = () => local.leer_equipo().usuarios.map((u) => [u.datos.id, u.datos.nombre, u.tiene_pin])

beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'traspaso-'))
  local = abrirLocal(join(carpeta, 'x.db'))
  r = abrirRespaldos(local, carpeta, () => [])
  const a = local.aprobar(local.nuevoCodigo().codigo, 'Caja') as { llave: string }
  equipo = local.equipoDe(a.llave) as Equipo
  expect(local.crear_local(equipo, { p_perfiles: base.perfiles, p_usuarios: base.usuarios.map((u) => (u.id === '#01' ? { ...u, nombre: 'Rai' } : u)), p_admin: '#01', p_pin: '739182', p_cambios: cargaInicial({ ...base, ...sinVentas(base as Base), turnos: [] }).flat() })).toEqual({ ok: true })
  token = (local.iniciar_turno(equipo, { p_usuario: '#01', p_pin: '739182' }) as { token: string }).token
  // Aquí #04 es Diego y ya tiene su PIN.
  local.guardar_usuario(equipo, { p_token: token, p_usuario: base.usuarios.find((u) => u.id === '#04'), p_pin: '482915' })
})

it('trae la carta, respeta los PIN y no se los presta a otra persona', async () => {
  const x = await traer(archivo(), false)
  expect(x.ok).toBe(true)
  expect(vivas('config')[0]).toMatchObject({ nombreLocal: 'Mi Bar' })
  expect(vivas('config')[0]).not.toHaveProperty('modoPruebas')
  expect(vivas('productos').map((p) => p.id)).toEqual(archivo().productos.map((p) => p.id))
  expect(todo().filter((f) => f.t === 'productos' && f.borrado).length).toBe(base.productos.length - 5)
  expect(vivas('cuentas')).toEqual([])
  const p = personas()
  expect(p).toContainEqual(['#01', 'Rai', true])
  expect(p).toContainEqual(['#04', 'Diego Muñoz', true])
  expect(p).toContainEqual(['#02', 'Nico', false])
  expect(p).toContainEqual(['#07', 'Pedro', false])
  expect(x.sinPin).toContain('Pedro #07')
  expect(local.iniciar_turno(equipo, { p_usuario: '#04', p_pin: '482915' })).toHaveProperty('token')
  expect(local.iniciar_turno(equipo, { p_usuario: '#07', p_pin: '482915' })).toHaveProperty('error')
})
it('con ventas: quedan a nombre de quien las hizo y las viejas no llenan los celulares', async () => {
  const d = archivo()
  expect((await traer(d, true)).ok).toBe(true)
  const c = vivas('cuentas')
  expect(c).toHaveLength(d.cuentas.length - 1)
  const eran = d.cuentas.filter((x) => x.garzonId === '#04' && x.id !== d.cuentas[0].id).map((x) => x.id)
  for (const x of c) expect(x.garzonId).toBe(eran.includes(x.id) ? '#07' : d.cuentas.find((k) => k.id === x.id)!.garzonId)
  expect(vivas('comandas').some((k) => k.garzonId === '#04')).toBe(false)
  // Repetirlo no duplica nada.
  expect((await traer(d, true)).ok).toBe(true)
  expect(vivas('cuentas')).toHaveLength(c.length)
  expect(personas().filter((p) => p[1] === 'Pedro')).toHaveLength(1)
})
it('guarda antes una copia que se puede recuperar', async () => {
  const { copia } = await traer(archivo(), false)
  expect(readdirSync(carpeta)).toContain(copia)
  expect(descifrar(readFileSync(join(carpeta, copia)), local.claveRespaldo())!.includes('La Esquina')).toBe(true)
})
it('no se puede con cuentas abiertas, sin permiso ni con un archivo adulterado, y entonces no cambia nada', async () => {
  const antes = JSON.stringify([todo(), personas()])
  const malo = async (mas: object) => { expect(await traer(archivo(), false, mas)).toHaveProperty('error'); expect(JSON.stringify([todo(), personas()])).toBe(antes) }
  await malo({ p_token: 'x' })
  await malo({ p_cambios: [{ t: 'pins', id: 'x', op: 'alta', v: {} }] })
  await malo({ p_cambios: [{ t: 'config', id: 'config', op: 'baja' }] })
  await malo({ p_perfiles: [{ id: 'admin', nombre: 'x', permisos: [] }] })
  await malo({ p_usuarios: 'x' })
  const garzon = (local.iniciar_turno(equipo, { p_usuario: '#04', p_pin: '482915' }) as { token: string }).token
  expect(await traer(archivo(), false, { p_token: garzon })).toHaveProperty('error')
  const cuenta = { ...base.cuentas[0], id: 'c1', estado: 'abierta', lineas: [], pagos: [] }
  local.sincronizar(equipo, { p_movimientos: [{ id: 'm', fecha: 'x', usuarioId: '#01', cambios: [{ t: 'cuentas', id: 'c1', op: 'alta', v: cuenta }] }], p_cursor: 0 })
  expect(await traer(archivo(), false)).toMatchObject({ codigo: 'abiertas' })
  expect(vivas('cuentas')).toHaveLength(1)
  expect((await traer(archivo(), false, { p_descartar: true })).ok).toBe(true)
  expect(vivas('cuentas')).toEqual([])
})
it('reconoce un archivo que no es de Comanda', () => {
  for (const x of ['hola', '[]', 'null', '{"config":{}}', JSON.stringify({ ...archivo(), mesas: [1] })]) expect(leerArchivo(x)).toHaveProperty('error')
  expect(leerArchivo(JSON.stringify(archivo()))).toHaveProperty('config')
  expect(JSON.stringify(paraTraspasar(archivo(), true).p_usuarios)).not.toMatch(/pinHash|sal"/)
})

it.each(['via_veneto', 'vacio'] as const)('cambiar la carta por «%s» deja solo lo nuevo y conserva personas y PIN', async (id) => {
  const antes = personas()
  const d = conPlantilla(base, id)
  expect(await traer({ ...d, usuarios: [], perfiles: [] }, false)).toMatchObject({ ok: true, sinPin: [] })
  expect(vivas('productos')).toHaveLength(d.productos.length)
  expect(vivas('mesas')).toHaveLength(d.mesas.length)
  expect(vivas('insumos')).toEqual([])
  expect(vivas('config')[0].nombreLocal).toBe(d.config.nombreLocal)
  expect(personas()).toEqual(antes)
})

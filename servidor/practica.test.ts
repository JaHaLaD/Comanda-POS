// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { cargaInicial } from '../src/domain/movimientos'
import type { Base } from '../src/store/base'
import { datosDePrueba } from '../src/store/seed'
import { sinVentas } from '../src/store/sinc'
import { abrirLocal, type Equipo, type Local } from './nucleo'
import { abrirPractica, type Practica } from './practica'
import { abrirRespaldos, descifrar } from './respaldos'

const base = datosDePrueba()
let real: Local, equipo: Equipo, d: string, archivo: string, practica: Practica, p_token: string
const entrar = (l: Local) => (l.iniciar_turno(equipo, { p_usuario: '#01', p_pin: '739182' }) as { token: string }).token
const filas = (l: Local, t: string) => { const x = l.sincronizar(equipo, { p_movimientos: [], p_cursor: 0 }); if ('error' in x) throw new Error(x.error); return x.filas.filter((f) => f.t === t && !f.borrado).map((f) => f.datos as Record<string, any>) }
let n = 0
const alta = (l: Local, t: string, v: object) => { const x = l.sincronizar(equipo, { p_movimientos: [{ id: `m${n++}`, fecha: 'x', usuarioId: '#01', cambios: [{ t, id: (v as { id: string }).id, op: 'alta', v }] }], p_cursor: 0 }); expect('rechazos' in x && x.rechazos).toEqual([]) }
const cuenta = (id: string, folio: number) => ({ ...base.cuentas[0], id, folio, estado: 'abierta', lineas: [], pagos: [] })

beforeEach(() => {
  vi.useRealTimers()
  d = mkdtempSync(join(tmpdir(), 'practica-'))
  archivo = join(d, 'practica.db')
  real = abrirLocal(join(d, 'comanda.db'))
  equipo = real.equipoDe((real.aprobarPrimero('Caja') as { llave: string }).llave) as Equipo
  expect(real.crear_local(equipo, { p_perfiles: base.perfiles, p_usuarios: base.usuarios, p_admin: '#01', p_pin: '739182', p_cambios: cargaInicial({ ...base, ...sinVentas(base as Base), turnos: [] }).flat() })).toEqual({ ok: true })
  p_token = entrar(real)
  practica = abrirPractica(real, archivo)
})

it('lo hecho en la práctica no toca el local y desaparece al terminar', async () => {
  const antes = JSON.stringify(real.sincronizar(equipo, { p_movimientos: [], p_cursor: 0 }))
  expect(await practica.iniciar(equipo, { p_token })).toEqual({ ok: true })
  const l = practica.actual()
  expect(l).not.toBe(real)
  expect(l.estado().local).not.toBe(real.estado().local)
  expect(filas(l, 'productos')).toHaveLength(base.productos.length)
  // La sesión de antes no sirve; el PIN, sí.
  expect(l.equipos_listar(equipo, { p_token })).toHaveProperty('error')
  const t = entrar(l)
  alta(l, 'cuentas', cuenta('c1', 1))
  l.guardar_usuario(equipo, { p_token: t, p_usuario: { ...base.usuarios[0], nombre: 'Otra' }, p_pin: '482915' })
  expect(JSON.stringify(real.sincronizar(equipo, { p_movimientos: [], p_cursor: 0 }))).toBe(antes)
  expect(practica.terminar(equipo, { p_token })).toHaveProperty('error')
  expect(practica.terminar(equipo, { p_token: t })).toEqual({ ok: true })
  expect(practica.actual()).toBe(real)
  expect(existsSync(archivo)).toBe(false)
  expect(filas(real, 'cuentas')).toEqual([])
  expect(entrar(real)).toBeTruthy()
})
it('la copia no guarda llaves de equipos ni la clave de los respaldos', async () => {
  const clave = real.claveRespaldo()
  await practica.iniciar(equipo, { p_token })
  const datos = readFileSync(archivo)
  expect(datos.includes(clave)).toBe(false)
  expect(practica.actual().hayEquipos()).toBe(true)
})
it('no empieza en medio de un servicio ni sin permiso', async () => {
  expect(await practica.iniciar(equipo, { p_token: 'x' })).toHaveProperty('codigo', 'sesion')
  alta(real, 'cuentas', cuenta('c1', 1))
  expect(await practica.iniciar(equipo, { p_token })).toMatchObject({ error: expect.stringMatching(/la cuenta abierta/) })
  expect(practica.activa()).toBe(false)
  expect(existsSync(archivo)).toBe(false)
})
it('si una mesa se abre mientras se copia, no empieza', async () => {
  const p = practica.iniciar(equipo, { p_token })
  alta(real, 'cuentas', cuenta('c1', 1))
  expect(await p).toHaveProperty('error')
  expect(practica.actual()).toBe(real)
})
it('sigue tras reiniciar el PC y termina sola a las 24 horas', async () => {
  await practica.iniciar(equipo, { p_token })
  alta((entrar(practica.actual()), practica.actual()), 'cuentas', cuenta('c1', 1))
  practica.cerrar()
  practica = abrirPractica(real, archivo)
  expect(filas(practica.actual(), 'cuentas')).toHaveLength(1)
  expect(practica.revisar()).toBe(false)
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 25 * 3600_000 })
  expect(practica.revisar()).toBe(true)
  expect(practica.actual()).toBe(real)
  expect(existsSync(archivo)).toBe(false)
})
it('un equipo autorizado durante la práctica también trabaja en ella', async () => {
  await practica.iniciar(equipo, { p_token })
  const nuevo = real.equipoDe((real.aprobar(real.nuevoCodigo().codigo, 'Celular') as { llave: string }).llave) as Equipo
  practica.sumar(nuevo)
  expect(practica.actual().iniciar_turno(nuevo, { p_usuario: '#01', p_pin: '739182' })).toHaveProperty('token')
})
it('empezar de cero borra las ventas, conserva lo demás y guarda una copia', async () => {
  const r = abrirRespaldos(real, d, () => [])
  alta(real, 'cuentas', cuenta('c1', 1))
  const id = real.estado().local
  expect(await r.empezarDeCero(equipo, { p_token, p_pin: '111112' })).toHaveProperty('codigo', 'pin')
  expect(filas(real, 'cuentas')).toHaveLength(1)
  expect(readdirSync(d).filter((x) => x.includes('antes-del-inicio'))).toEqual([])
  const x = await r.empezarDeCero(equipo, { p_token, p_pin: '739182' }) as { copia: string }
  expect(descifrar(readFileSync(join(d, x.copia)), real.claveRespaldo())!.length).toBeGreaterThan(1000)
  expect(filas(real, 'cuentas')).toEqual([])
  expect(filas(real, 'productos')).toHaveLength(base.productos.length)
  expect(real.estado().local).not.toBe(id)
  entrar(real)
  alta(real, 'cuentas', cuenta('c2', 1))
  expect(filas(real, 'cuentas')[0].folio).toBe(1)
})

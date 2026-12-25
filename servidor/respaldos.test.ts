// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { abrirLocal, type Equipo } from './nucleo'
import { abrirRespaldos, cifrar, descifrar } from './respaldos'

const nuevo = () => {
  const d = mkdtempSync(join(tmpdir(), 'comanda-'))
  const [dentro, fuera] = [join(d, 'respaldos'), join(d, 'pendrive')]
  mkdirSync(dentro); mkdirSync(fuera)
  const local = abrirLocal(join(d, 'comanda.db'))
  const llave = local.aprobarPrimero('Caja') as { llave: string }
  let externas: string[] = []
  return { local, dentro, fuera, conectar: () => { externas = [fuera] }, r: abrirRespaldos(local, dentro, () => externas), equipo: local.equipoDe(llave.llave) as Equipo }
}
const crear = (x: ReturnType<typeof nuevo>) => x.local.crear_local(x.equipo, {
  p_perfiles: [{ id: 'admin', nombre: 'A', permisos: ['equipo', 'configurar'] }], p_usuarios: [{ id: '#01', nombre: 'Rosa', perfilId: 'admin', activo: true }], p_admin: '#01', p_pin: '739182',
  p_cambios: [{ t: 'config', id: 'config', op: 'alta', v: { nombreLocal: 'La Esquina' } }],
})

it('solo el primer equipo del propio PC entra sin código', () => {
  const a = nuevo()
  expect(a.local.aprobarPrimero('Otro')).toHaveProperty('error')
})

it('respalda una vez al día, copia al pendrive y se recupera en otro PC', async () => {
  const a = nuevo()
  await a.r.revisar()
  expect(readdirSync(a.dentro)).toEqual([])
  crear(a)
  await a.r.revisar()
  const [archivo] = readdirSync(a.dentro)
  expect(archivo).toMatch(/^comanda-\d{4}-\d\d-\d\d\.respaldo$/)
  expect(readdirSync(a.fuera)).toEqual([])
  a.conectar()
  await a.r.revisar()
  expect(readdirSync(a.fuera)).toEqual([archivo])
  const { ultimo } = a.local.estadoRespaldo()
  await a.r.revisar()
  expect(a.local.estadoRespaldo().ultimo).toBe(ultimo)

  const x = readFileSync(join(a.fuera, archivo))
  const clave = a.local.claveRespaldo()
  expect(clave).toMatch(/^([A-Z0-9]{5}-){4}[A-Z0-9]{5}$/)
  expect(x.includes('La Esquina')).toBe(false)
  const plano = descifrar(x, clave)!
  expect(plano.includes('La Esquina')).toBe(true)

  const b = nuevo()
  expect(b.r.restaurar(b.equipo, x, 'AAAAA-AAAAA-AAAAA-AAAAA-AAAAA')).toHaveProperty('error')
  expect(b.r.restaurar(b.equipo, Buffer.from('hola'), clave)).toHaveProperty('error')
  const roto = Buffer.from(x); roto[roto.length - 5] ^= 1
  expect(b.r.restaurar(b.equipo, roto, clave)).toHaveProperty('error')
  expect(b.r.restaurar(b.equipo, cifrar(Buffer.from('no es una base'), clave), clave) ?? {}).toHaveProperty('error')
  expect(b.r.restaurar(b.equipo, x, clave.toLowerCase().replaceAll('-', ' '))).toEqual({ ok: true })
  expect(b.r.restaurar(b.equipo, x, clave)).toHaveProperty('error')
  expect(b.local.iniciar_turno(b.equipo, { p_usuario: '#01', p_pin: '739182' })).toHaveProperty('token')
  expect(b.local.estado().local).not.toBe(a.local.estado().local)
  const s = b.local.sincronizar(b.equipo, { p_movimientos: [], p_cursor: 0 })
  expect('filas' in s && s.filas.find((f) => f.t === 'config')?.datos).toMatchObject({ nombreLocal: 'La Esquina' })
  // El equipo del PC viejo no queda autorizado en el nuevo.
  expect(b.local.claveRespaldo()).toBe(clave)
  const { token } = b.local.iniciar_turno(b.equipo, { p_usuario: '#01', p_pin: '739182' }) as { token: string }
  const l = b.local.equipos_listar(b.equipo, { p_token: token })
  expect('equipos' in l && l.equipos).toHaveLength(1)
})

it('guarda 30 días, no toca otros archivos y pide administrador', async () => {
  const a = nuevo()
  crear(a)
  for (let i = 1; i <= 31; i++) writeFileSync(join(a.dentro, `comanda-2020-01-${String(i).padStart(2, '0')}.respaldo`), 'x')
  writeFileSync(join(a.dentro, 'fotos.zip'), 'x')
  await a.r.hacer()
  const f = readdirSync(a.dentro)
  expect(f.filter((x) => x.endsWith('.respaldo'))).toHaveLength(30)
  expect(f).toContain('fotos.zip')
  expect(f).not.toContain('comanda-2020-01-01.respaldo')
  expect(f.some((x) => /tmp|nuevo/.test(x))).toBe(false)
  for (const x of [a.r.respaldo_clave(a.equipo, {}), a.r.respaldo_estado(a.equipo, {}), await a.r.respaldo_ahora(a.equipo, {}), await a.r.descargar(a.equipo, {})]) expect(x).toHaveProperty('codigo', 'sesion')
})

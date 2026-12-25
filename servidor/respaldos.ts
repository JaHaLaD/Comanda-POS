import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Equipo, Falla, Local } from './nucleo'

/** Copias cifradas de los datos. Sin la clave de recuperación nadie puede leerlas, tampoco quien se robe el pendrive. */

const MARCA = Buffer.from('COMANDA1')
const CARPETA_EXTERNA = 'ComandaRespaldos'
const GUARDAR = 30
const CADA_MS = 20 * 3600_000
const NOMBRE = /^comanda-\d{4}-\d{2}-\d{2}\.respaldo$/

const limpiar = (clave: string) => clave.toUpperCase().replace(/[^A-Z0-9]/g, '')
const llaveDe = (clave: string, sal: Buffer) => scryptSync(limpiar(clave), sal, 32)

export function cifrar(datos: Buffer, clave: string): Buffer {
  const [sal, iv] = [randomBytes(16), randomBytes(12)]
  const c = createCipheriv('aes-256-gcm', llaveDe(clave, sal), iv)
  const cuerpo = Buffer.concat([c.update(gzipSync(datos)), c.final()])
  return Buffer.concat([MARCA, sal, iv, c.getAuthTag(), cuerpo])
}
export function descifrar(x: Buffer, clave: string): Buffer | undefined {
  if (x.length < 60 || !x.subarray(0, 8).equals(MARCA)) return
  try {
    const d = createDecipheriv('aes-256-gcm', llaveDe(clave, x.subarray(8, 24)), x.subarray(24, 36))
    d.setAuthTag(x.subarray(36, 52))
    return gunzipSync(Buffer.concat([d.update(x.subarray(52)), d.final()]))
  } catch { return }
}

/** Pendrives o discos donde alguien creó la carpeta ComandaRespaldos. */
export const unidadesExternas = (): string[] =>
  process.platform !== 'win32' ? [] : [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => join(`${l}:\\`, CARPETA_EXTERNA)).filter((d) => { try { return existsSync(d) } catch { return false } })

export interface EstadoRespaldo { ultimo?: number; externo?: number; error?: string }
export type Respaldos = ReturnType<typeof abrirRespaldos>

export function abrirRespaldos(local: Local, carpeta: string, externas: () => string[] = unidadesExternas) {
  let ocupado: Promise<Buffer> | undefined
  const guardar = (donde: string, nombre: string, x: Buffer) => {
    writeFileSync(join(donde, `${nombre}.nuevo`), x, { mode: 0o600, flush: true })
    renameSync(join(donde, `${nombre}.nuevo`), join(donde, nombre))
    const viejos = readdirSync(donde).filter((f) => NOMBRE.test(f)).sort().slice(0, -GUARDAR)
    for (const f of viejos) rmSync(join(donde, f), { force: true })
  }
  async function crear(): Promise<Buffer> {
    const tmp = join(carpeta, 'copia.tmp')
    try {
      rmSync(tmp, { force: true })
      await local.copiar(tmp)
      const datos = readFileSync(tmp)
      const clave = local.claveRespaldo()
      const x = cifrar(datos, clave)
      // Un respaldo que no se puede abrir es peor que no tenerlo: se comprueba antes de guardarlo.
      if (!descifrar(x, clave)?.equals(datos)) throw new Error('La copia no pasó la comprobación.')
      return x
    } finally { rmSync(tmp, { force: true }) }
  }
  const SIN_COPIA: Falla = { error: 'No se pudo guardar una copia de lo que hay ahora, así que no se cambió nada. Revisa que el PC tenga espacio libre.' }
  const copiarAntes = async (de: 'traspaso' | 'inicio'): Promise<string | undefined> => {
    const copia = `comanda-antes-del-${de}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.respaldo`
    try { guardar(carpeta, copia, await unico()); return copia } catch (e) { console.error(new Date().toISOString(), 'Copia previa:', e) }
  }
  const unico = () => (ocupado ??= crear().finally(() => { ocupado = undefined }))

  async function hacer(): Promise<EstadoRespaldo> {
    const previo = local.estadoRespaldo()
    let e: EstadoRespaldo
    try {
      const x = await unico()
      const hoy = new Date()
      const nombre = `comanda-${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}.respaldo`
      guardar(carpeta, nombre, x)
      e = { ultimo: Date.now(), externo: previo.externo }
      for (const d of externas()) {
        try { guardar(d, nombre, x); e.externo = Date.now() } catch { e.error = `No se pudo copiar en ${d}. Revisa el pendrive.` }
      }
    } catch (x) {
      console.error(new Date().toISOString(), 'Respaldo:', x)
      e = { ...previo, error: 'No se pudo hacer el respaldo. Revisa que el PC tenga espacio libre.' }
    }
    local.estadoRespaldo(e)
    return e
  }
  return {
    hacer,
    /** Se llama cada tanto: respalda una vez al día, y apenas aparece un pendrive que no tenga la copia. */
    async revisar(): Promise<void> {
      if (!local.estado().listo) return
      const { ultimo = 0, externo = 0 } = local.estadoRespaldo()
      if (Date.now() - ultimo > CADA_MS || (externas().length && Date.now() - externo > CADA_MS)) await hacer()
    },
    /** Traer datos reemplaza lo que hay: si no se pudo guardar una copia antes, no se toca nada. */
    async traspasar(equipo: Equipo, p: Record<string, any>): Promise<object> {
      const r = local.comoAdmin(equipo, p.p_token, () => ({ ok: true }))
      if ('error' in r) return r
      const copia = await copiarAntes('traspaso')
      if (!copia) return SIN_COPIA
      const x = local.traspasar(equipo, p)
      return 'error' in x ? x : { ...x, copia }
    },
    async empezarDeCero(equipo: Equipo, p: Record<string, any>): Promise<object> {
      const r = local.comoAdmin(equipo, p.p_token, () => ({ ok: true }))
      if ('error' in r) return r
      const copia = await copiarAntes('inicio')
      if (!copia) return SIN_COPIA
      const x = local.empezarDeCero(equipo, p)
      if ('error' in x) rmSync(join(carpeta, copia), { force: true })
      return 'error' in x ? x : { ...x, copia }
    },
    respaldo_estado: (equipo: Equipo, p: Record<string, any>) => local.comoAdmin(equipo, p.p_token, () => ({ ...local.estadoRespaldo(), externas: externas(), carpeta })),
    respaldo_clave: (equipo: Equipo, p: Record<string, any>) => local.comoAdmin(equipo, p.p_token, (yo) => { local.anotar('clave_vista', equipo.id, yo); return { clave: local.claveRespaldo() } }),
    async respaldo_ahora(equipo: Equipo, p: Record<string, any>): Promise<object> {
      const r = local.comoAdmin(equipo, p.p_token, () => ({ ok: true }))
      return 'error' in r ? r : { ...(await hacer()), externas: externas(), carpeta }
    },
    async descargar(equipo: Equipo, p: Record<string, any>): Promise<Buffer | Falla> {
      const r = local.comoAdmin(equipo, p.p_token, (yo) => { local.anotar('respaldo_descargado', equipo.id, yo); return { ok: true } })
      return 'error' in r ? r : unico()
    },
    restaurar(equipo: Equipo, x: Buffer, clave: string): { ok: true } | Falla {
      if (local.estado().listo) return { error: 'Este servidor ya tiene un local. Un respaldo solo se carga en uno nuevo.' }
      if (!x.subarray(0, 8).equals(MARCA)) return { error: 'El archivo no es un respaldo de Comanda.' }
      const datos = descifrar(x, clave)
      if (!datos) return { error: 'La clave de recuperación no corresponde a este respaldo, o el archivo está dañado.' }
      const tmp = join(carpeta, 'restaurar.tmp')
      try {
        writeFileSync(tmp, datos, { mode: 0o600 })
        const db = new DatabaseSync(tmp, { readOnly: true })
        try { if ((db.prepare('pragma integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok') return { error: 'El respaldo está dañado. Prueba con otro.' } } finally { db.close() }
        return local.restaurar(tmp, equipo)
      } catch (e) {
        console.error(new Date().toISOString(), 'Restaurar:', e)
        return { error: 'El respaldo está dañado o es de otra versión. Prueba con otro.' }
      } finally { rmSync(tmp, { force: true }) }
    },
  }
}

// @vitest-environment node
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { abrirApp, RUTA_AUTORIDAD, RUTA_SERVIDOR } from './apk'
import { abrirCertificados } from './certificados'

const hayApksigner = (() => { try { execFileSync('apksigner', ['--version'], { stdio: 'pipe' }); return true } catch { return false } })()

it('entrega la app con el certificado y la dirección del local, siempre con la misma firma', async () => {
  const d = mkdtempSync(join(tmpdir(), 'comanda-'))
  const base = join(d, 'base.apk')
  const c = await abrirCertificados(d, () => ['192.168.1.20'])
  const abrir = () => abrirApp(base, join(d, 'firma.pem'), c.autoridad)
  expect(abrir().hay()).toBe(false)
  expect(await abrir().armar([])).toBeUndefined()
  const grande = new Uint8Array(2_500_000).map((_, i) => i * 31)
  writeFileSync(base, zipSync({ 'AndroidManifest.xml': strToU8('x'), 'classes.dex': grande, 'resources.arsc': strToU8('abc'), [RUTA_AUTORIDAD]: strToU8('-'), [RUTA_SERVIDOR]: strToU8('{}') }))
  const apk = (await abrir().armar(['https://192.168.1.20:7443']))!
  const x = unzipSync(apk)
  expect(JSON.parse(strFromU8(x[RUTA_SERVIDOR]))).toEqual({ direcciones: ['https://192.168.1.20:7443'] })
  expect(Buffer.from(strFromU8(x[RUTA_AUTORIDAD]).replace(/-----[^-]+-----|\s/g, ''), 'base64').equals(c.autoridad)).toBe(true)
  expect(Buffer.from(x['classes.dex']).equals(Buffer.from(grande))).toBe(true)
  // Android exige los recursos sin comprimir y alineados a 4.
  expect(apk.indexOf('abc') % 4).toBe(0)
  const llave = readFileSync(join(d, 'firma.pem'), 'utf8')
  await abrir().armar(['https://10.0.0.5:7443'])
  expect(readFileSync(join(d, 'firma.pem'), 'utf8')).toBe(llave)
  if (!hayApksigner) return
  const salida = join(d, 'Comanda.apk')
  writeFileSync(salida, apk)
  const v = execFileSync('apksigner', ['verify', '--verbose', '--min-sdk-version', '26', salida], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  expect(v).toMatch(/v2 scheme[^\n]*true/)
  apk[1000] ^= 1
  writeFileSync(salida, apk)
  expect(() => execFileSync('apksigner', ['verify', '--min-sdk-version', '26', salida], { stdio: 'pipe' })).toThrow()
}, 30_000)

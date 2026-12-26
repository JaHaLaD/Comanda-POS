import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import { unzipSync, strToU8 } from 'fflate'
import { createHash, createPrivateKey, createPublicKey, createSign, webcrypto } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * La app de Android sale de este PC, no de una tienda: se le agrega el certificado y la dirección del local, y se firma con
 * una llave que vive solo aquí. Android no acepta una actualización firmada por otro.
 */

export const RUTA_AUTORIDAD = 'res/raw/autoridad.pem'
export const RUTA_SERVIDOR = 'assets/servidor.json'

const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b }
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }
/** Con el largo adelante, como lo pide el formato. */
const lp = (...x: Buffer[]) => { const b = Buffer.concat(x); return Buffer.concat([u32(b.length), b]) }

const TABLA = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

/** Zip sin comprimir y alineado a 4 bytes: Android lee los recursos directo del archivo. */
function empaquetar(archivos: Record<string, Uint8Array>): { contenido: Buffer; indice: Buffer; n: number } {
  const [partes, indice]: Buffer[][] = [[], []]
  let pos = 0
  let n = 0
  for (const [ruta, datos] of Object.entries(archivos)) {
    if (ruta.endsWith('/')) continue
    const nombre = Buffer.from(ruta)
    // Fecha fija (1-1-1980): el mismo local produce siempre el mismo archivo.
    const comun = Buffer.concat([u16(10), u16(0x800), u16(0), u16(0), u16(0x21), u32(crc(datos)), u32(datos.length), u32(datos.length), u16(nombre.length)])
    const relleno = Buffer.alloc((4 - ((pos + 30 + nombre.length) % 4)) % 4)
    const cabeza = Buffer.concat([u32(0x04034b50), comun, u16(relleno.length), nombre, relleno])
    indice.push(Buffer.concat([u32(0x02014b50), u16(10), comun, u16(0), u16(0), u16(0), u16(0), u32(0), u32(pos), nombre]))
    partes.push(cabeza, Buffer.from(datos))
    pos += cabeza.length + datos.length
    n++
  }
  return { contenido: Buffer.concat(partes), indice: Buffer.concat(indice), n }
}
const cierre = (n: number, largo: number, donde: number) => Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(n), u16(n), u32(largo), u32(donde), u16(0)])

const TROZO = 1 << 20
const sha = (...x: Buffer[]) => { const h = createHash('sha256'); for (const b of x) h.update(b); return h.digest() }
const ECDSA_SHA256 = 0x0201

/** APK Signature Scheme v2 (Android 7 en adelante). */
function firmar(base: Record<string, Uint8Array>, llavePem: string, certificado: Buffer): Buffer {
  const { contenido, indice, n } = empaquetar(base)
  const fin = cierre(n, indice.length, contenido.length)
  const trozos: Buffer[] = []
  for (const s of [contenido, indice, fin]) for (let i = 0; i < s.length; i += TROZO) { const t = s.subarray(i, i + TROZO); trozos.push(sha(Buffer.from([0xa5]), u32(t.length), t)) }
  const resumen = sha(Buffer.from([0x5a]), u32(trozos.length), ...trozos)
  const firmado = Buffer.concat([lp(lp(u32(ECDSA_SHA256), lp(resumen))), lp(lp(certificado)), lp()])
  const llave = createPrivateKey(llavePem)
  const firma = createSign('sha256').update(firmado).sign(llave)
  const publica = createPublicKey(llave).export({ type: 'spki', format: 'der' }) as Buffer
  const valor = lp(lp(lp(firmado), lp(lp(u32(ECDSA_SHA256), lp(firma))), lp(publica)))
  const par = Buffer.concat([u64(valor.length + 4), u32(0x7109871a), valor])
  const largo = u64(par.length + 24)
  const bloque = Buffer.concat([largo, par, largo, Buffer.from('APK Sig Block 42')])
  return Buffer.concat([contenido, bloque, indice, cierre(n, indice.length, contenido.length + bloque.length)])
}

export interface AppAndroid { hay: () => boolean; armar: (direcciones: string[]) => Promise<Buffer | undefined> }

/** `base`: la app sin firmar que viene en el instalador. `archivoLlave`: junto a los datos del local. */
export function abrirApp(base: string, archivoLlave: string, autoridad: Buffer): AppAndroid {
  let lista: { de: string; apk: Buffer } | undefined
  const llave = async () => {
    if (!existsSync(archivoLlave)) {
      const cripto = webcrypto as unknown as Crypto
      x509.cryptoProvider.set(cripto)
      const alg = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
      const keys = await cripto.subtle.generateKey(alg, true, ['sign', 'verify']) as CryptoKeyPair
      const c = await x509.X509CertificateGenerator.createSelfSigned({
        serialNumber: '01', name: 'CN=App Comanda del local', keys, signingAlgorithm: alg, notBefore: new Date(Date.now() - 86_400_000), notAfter: new Date(Date.now() + 30 * 365 * 86_400_000),
      })
      const pem = `${x509.PemConverter.encode(await cripto.subtle.exportKey('pkcs8', keys.privateKey), 'PRIVATE KEY')}\n${c.toString('pem')}\n`
      writeFileSync(`${archivoLlave}.nuevo`, pem, { mode: 0o600, flush: true })
      renameSync(`${archivoLlave}.nuevo`, archivoLlave)
    }
    const pem = readFileSync(archivoLlave, 'utf8')
    const corte = pem.indexOf('-----BEGIN CERTIFICATE')
    return { llave: pem.slice(0, corte), certificado: Buffer.from(new x509.X509Certificate(pem.slice(corte).trim()).rawData) }
  }
  return {
    hay: () => existsSync(base),
    async armar(direcciones) {
      const de = direcciones.join()
      if (lista?.de === de) return lista.apk
      if (!existsSync(base)) return
      const archivos = unzipSync(readFileSync(base))
      if (!archivos[RUTA_AUTORIDAD] || !archivos[RUTA_SERVIDOR]) throw new Error('La app base no es la esperada.')
      archivos[RUTA_AUTORIDAD] = strToU8(x509.PemConverter.encode(new Uint8Array(autoridad), 'CERTIFICATE'))
      archivos[RUTA_SERVIDOR] = strToU8(JSON.stringify({ direcciones }))
      const k = await llave()
      lista = { de, apk: firmar(archivos, k.llave, k.certificado) }
      return lista.apk
    },
  }
}

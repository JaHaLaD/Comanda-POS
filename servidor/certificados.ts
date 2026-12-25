import 'reflect-metadata'
import * as x509 from '@peculiar/x509'
import { createHash, webcrypto, X509Certificate } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { hostname, networkInterfaces } from 'node:os'
import { join } from 'node:path'

/**
 * El local tiene su propia autoridad de certificados. Cada equipo la instala una vez y desde ahí comprueba que habla con
 * este PC y no con otro. La autoridad solo puede firmar direcciones de redes privadas: aunque alguien robara su llave,
 * no serviría para hacerse pasar por un banco o cualquier sitio de internet.
 */

const cripto = webcrypto as unknown as Crypto
x509.cryptoProvider.set(cripto)
const EC = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
const DIA = 86_400_000
const DURA_AUTORIDAD = 3650 * DIA
/** Los celulares no aceptan certificados de sitio más largos. */
const DURA_SITIO = 390 * DIA
const RENOVAR = 60 * DIA
const REDES = [[10, 0, 0, 0, 255, 0, 0, 0], [172, 16, 0, 0, 255, 240, 0, 0], [192, 168, 0, 0, 255, 255, 0, 0], [169, 254, 0, 0, 255, 255, 0, 0], [127, 0, 0, 0, 255, 0, 0, 0]]
const VIRTUALES = /vethernet|virtual|vmware|vbox|wsl|docker|br-|veth|loopback|bluetooth|tailscale|zerotier|tun|tap/i

const der = (tipo: number, ...partes: (number[] | Buffer)[]) => {
  const cuerpo = Buffer.concat(partes.map((p) => Buffer.from(p)))
  const n = cuerpo.length
  return Buffer.concat([Buffer.from(n < 128 ? [tipo, n] : [tipo, 0x81, n]), cuerpo])
}
/** RFC 5280, 4.2.1.10: solo IP privadas y nombres «algo.local». */
const soloRedLocal = () =>
  new x509.Extension('2.5.29.30', true, new Uint8Array(der(0x30, der(0xa0,
    ...REDES.map((r) => der(0x30, der(0x87, r))), ...['local', 'localhost'].map((d) => der(0x30, der(0x82, Buffer.from(d))))))))

const esPrivada = (ip: string) => {
  const p = ip.split('.').map(Number)
  return REDES.some((r) => r.slice(0, 4).every((v, i) => (p[i] & r[i + 4]) === v))
}
/** IP de este PC en la red del local; primero las de tarjetas de verdad. */
export function ipsLocales(): string[] {
  return Object.entries(networkInterfaces())
    .flatMap(([nombre, xs]) => (xs ?? []).filter((x) => x.family === 'IPv4' && !x.internal && esPrivada(x.address) && !x.address.startsWith('169.254.')).map((x) => ({ ip: x.address, v: VIRTUALES.test(nombre) })))
    .sort((a, b) => Number(a.v) - Number(b.v)).map((x) => x.ip)
}

const serie = () => { const b = cripto.getRandomValues(new Uint8Array(16)); b[0] = (b[0] & 0x7f) | 0x40; return Buffer.from(b).toString('hex') }
const pemLlave = async (k: CryptoKey) => x509.PemConverter.encode(await cripto.subtle.exportKey('pkcs8', k), 'PRIVATE KEY')
const leerLlave = (pem: string) => cripto.subtle.importKey('pkcs8', x509.PemConverter.decode(pem)[0], EC, true, ['sign'])
const generar = () => cripto.subtle.generateKey(EC, true, ['sign', 'verify']) as Promise<CryptoKeyPair>
/** Un corte de luz a medio escribir no puede dejar una llave rota. */
const guardar = (archivo: string, texto: string) => { writeFileSync(`${archivo}.nuevo`, texto, { mode: 0o600, flush: true }); renameSync(`${archivo}.nuevo`, archivo) }

export interface Certificados { sitio: () => { key: string; cert: string }; autoridad: Buffer; huella: string; revisar: () => Promise<boolean> }

export async function abrirCertificados(carpeta: string, ips: () => string[] = ipsLocales): Promise<Certificados> {
  const archivo = join(carpeta, 'autoridad.pem')
  if (!existsSync(archivo)) {
    const keys = await generar()
    const marca = createHash('sha256').update(new Uint8Array(await cripto.subtle.exportKey('spki', keys.publicKey))).digest('hex').slice(0, 6).toUpperCase()
    const c = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: serie(), name: `CN=Comanda del local ${marca}`, keys, signingAlgorithm: EC,
      notBefore: new Date(Date.now() - DIA), notAfter: new Date(Date.now() + DURA_AUTORIDAD),
      extensions: [
        new x509.BasicConstraintsExtension(true, 0, true), new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign, true),
        await x509.SubjectKeyIdentifierExtension.create(keys.publicKey), soloRedLocal(),
      ],
    })
    guardar(archivo, `${await pemLlave(keys.privateKey)}\n${c.toString('pem')}\n`)
  }
  const pem = readFileSync(archivo, 'utf8')
  const corte = pem.indexOf('-----BEGIN CERTIFICATE')
  const llave = await leerLlave(pem.slice(0, corte).trim())
  const autoridad = new x509.X509Certificate(pem.slice(corte).trim())

  let actual = { key: '', cert: '', de: '', hasta: 0 }
  const revisar = async (): Promise<boolean> => {
    const lista = ['127.0.0.1', ...new Set(ips())]
    const de = lista.join()
    if (actual.de === de && actual.hasta - Date.now() > RENOVAR) return false
    const keys = await generar()
    const hasta = Math.min(Date.now() + DURA_SITIO, autoridad.notAfter.getTime())
    const nombre = hostname().toLowerCase().replace(/\.local$/, '')
    const c = await x509.X509CertificateGenerator.create({
      serialNumber: serie(), subject: 'CN=Comanda Servidor', issuer: autoridad.subject, publicKey: keys.publicKey, signingKey: llave, signingAlgorithm: EC,
      notBefore: new Date(Date.now() - DIA), notAfter: new Date(hasta),
      extensions: [
        new x509.BasicConstraintsExtension(false, undefined, true), new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
        new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
        await x509.AuthorityKeyIdentifierExtension.create(autoridad.publicKey),
        new x509.SubjectAlternativeNameExtension([
          ...lista.map((value) => ({ type: 'ip' as const, value })), { type: 'dns', value: 'localhost' },
          ...(/^[a-z0-9-]{1,63}$/.test(nombre) ? [{ type: 'dns' as const, value: `${nombre}.local` }] : []),
        ]),
      ],
    })
    // La llave del sitio vive solo en la memoria: se crea una nueva en cada inicio.
    actual = { key: await pemLlave(keys.privateKey), cert: c.toString('pem'), de, hasta }
    return true
  }
  await revisar()
  const raw = Buffer.from(autoridad.rawData)
  return { sitio: () => ({ key: actual.key, cert: actual.cert }), autoridad: raw, huella: new X509Certificate(raw).fingerprint256, revisar }
}

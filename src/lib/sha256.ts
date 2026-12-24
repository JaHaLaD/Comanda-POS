/**
 * SHA-256 síncrono. crypto.subtle es asíncrono y no está disponible en http de red local,
 * que es como se instalará en muchas tablets.
 */
const primos: number[] = []
for (let n = 2; primos.length < 64; n++) if (primos.every((p) => n % p)) primos.push(n)
const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0
const K = primos.map((p) => frac(Math.cbrt(p)))
const H0 = primos.slice(0, 8).map((p) => frac(Math.sqrt(p)))
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))

export function sha256(texto: string): string {
  const datos = new TextEncoder().encode(texto)
  const largo = Math.ceil((datos.length + 9) / 64) * 64
  const buf = new Uint8Array(largo)
  buf.set(datos)
  buf[datos.length] = 0x80
  const vista = new DataView(buf.buffer)
  vista.setUint32(largo - 8, Math.floor((datos.length * 8) / 2 ** 32))
  vista.setUint32(largo - 4, (datos.length * 8) >>> 0)
  const h = [...H0]
  const w = new Int32Array(64)
  for (let i = 0; i < largo; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = vista.getInt32(i + t * 4)
    for (let t = 16; t < 64; t++) {
      const a = w[t - 15]
      const b = w[t - 2]
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10)
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0
    }
    let [a, b, c, d, e, f, g, k] = h
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const t1 = (k + s1 + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
    }
    ;[a, b, c, d, e, f, g, k].forEach((v, j) => (h[j] = (h[j] + v) | 0))
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}

export const hashPin = (pin: string, sal: string) => sha256(`${sal}:${pin}`)

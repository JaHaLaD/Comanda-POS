/** Deja una foto de factura lista para leer: endereza, quita sombras y borra las líneas de la tabla, que confunden al lector. */

export interface Gris { ancho: number; alto: number; px: Uint8Array }

/** Blanco y negro comparando cada punto con lo que lo rodea: así una sombra no se vuelve una mancha. 1 = tinta. */
export function tinta({ ancho: w, alto: h, px }: Gris): Uint8Array {
  const suma = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let fila = 0
    for (let x = 0; x < w; x++) { fila += px[y * w + x]; suma[(y + 1) * (w + 1) + x + 1] = suma[y * (w + 1) + x + 1] + fila }
  }
  const r = Math.max(8, Math.round(w / 60))
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.max(0, y - r), Math.min(h, y + r + 1)]
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.max(0, x - r), Math.min(w, x + r + 1)]
      const media = (suma[y1 * (w + 1) + x1] - suma[y0 * (w + 1) + x1] - suma[y1 * (w + 1) + x0] + suma[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0))
      if (px[y * w + x] < media * 0.86) out[y * w + x] = 1
    }
  }
  return out
}

/** Cuántos grados está girado el texto: el ángulo donde las filas quedan más marcadas. */
export function inclinacion(t: Uint8Array, w: number, h: number): number {
  const puntos: [number, number][] = []
  const paso = Math.max(1, Math.round(w / 700))
  for (let y = 0; y < h; y += paso) for (let x = 0; x < w; x += paso) if (t[y * w + x]) puntos.push([x / paso, y / paso])
  if (puntos.length < 200) return 0
  const n = Math.ceil((w + h) / paso) * 2
  const nota = (grados: number) => {
    const [s, c] = [Math.sin((grados * Math.PI) / 180), Math.cos((grados * Math.PI) / 180)]
    const filas = new Uint32Array(n)
    for (const [x, y] of puntos) filas[Math.round(y * c - x * s + n / 2)]++
    let v = 0
    for (let i = 1; i < n; i++) v += (filas[i] - filas[i - 1]) ** 2
    return v
  }
  const mejor = (desde: number, hasta: number, cada: number) => {
    let [g, max] = [0, -1]
    for (let a = desde; a <= hasta + 1e-9; a += cada) { const v = nota(a); if (v > max) [g, max] = [a, v] }
    return g
  }
  const grueso = mejor(-8, 8, 0.5)
  return mejor(grueso - 0.5, grueso + 0.5, 0.1)
}

/** Borra lo que es mucho más grande que una letra (líneas de tabla, recuadros, logos) y el polvo. */
export function soloTexto(t: Uint8Array, w: number, h: number): Uint8Array {
  const visto = new Uint8Array(t.length)
  const pila = new Int32Array(t.length)
  const trozos: { de: number; a: number; w: number; h: number }[] = []
  const orden = new Int32Array(t.length)
  let n = 0
  for (let i = 0; i < t.length; i++) {
    if (!t[i] || visto[i]) continue
    let [p, x0, x1, y0, y1] = [0, w, 0, h, 0]
    const de = n
    pila[p++] = i
    visto[i] = 1
    while (p) {
      const k = pila[--p]
      orden[n++] = k
      const [x, y] = [k % w, (k / w) | 0]
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [a, b] = [x + dx, y + dy]
        if (a < 0 || b < 0 || a >= w || b >= h) continue
        const j = b * w + a
        if (t[j] && !visto[j]) { visto[j] = 1; pila[p++] = j }
      }
    }
    trozos.push({ de, a: n, w: x1 - x0 + 1, h: y1 - y0 + 1 })
  }
  const altos = trozos.filter((c) => c.h >= 8 && c.h < h / 8 && c.w < c.h * 3).map((c) => c.h).sort((a, b) => a - b)
  const letra = altos[altos.length >> 1] ?? 24
  const out = new Uint8Array(t)
  for (const c of trozos)
    if (c.h > letra * 4 || c.w > letra * 12 || (c.w > letra * 3 && c.h < letra * 0.35) || c.a - c.de < Math.max(3, (letra * letra) / 120))
      for (let i = c.de; i < c.a; i++) out[orden[i]] = 0
  return out
}

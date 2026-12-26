// Escribe los sonidos de src/avisos/tonos.ts como recursos de la app.
import { mkdirSync, writeFileSync } from 'node:fs'
import { FRECUENCIA, muestras, TONOS } from '../src/avisos/tonos.ts'

const carpeta = process.argv[2]
mkdirSync(carpeta, { recursive: true })
for (const { id } of TONOS) {
  const x = Int16Array.from(muestras(id), (v) => Math.round(v * 32767))
  const c = Buffer.alloc(44)
  c.write('RIFF', 0); c.writeUInt32LE(36 + x.byteLength, 4); c.write('WAVEfmt ', 8); c.writeUInt32LE(16, 16); c.writeUInt16LE(1, 20); c.writeUInt16LE(1, 22)
  c.writeUInt32LE(FRECUENCIA, 24); c.writeUInt32LE(FRECUENCIA * 2, 28); c.writeUInt16LE(2, 32); c.writeUInt16LE(16, 34); c.write('data', 36); c.writeUInt32LE(x.byteLength, 40)
  writeFileSync(`${carpeta}/tono_${id}.wav`, Buffer.concat([c, Buffer.from(x.buffer)]))
}

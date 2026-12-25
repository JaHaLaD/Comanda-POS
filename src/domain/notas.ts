import type { Config } from './types'

const DE_FABRICA = ['Primero las entradas', 'Salir todo junto', 'Esperar aviso', 'Urgente', 'Para llevar']
export const frasesDe = (c: Config): string[] => c.frasesEstacion ?? DE_FABRICA

export const MAX_NOTA = 120
const UNION = ' · '
const partes = (nota: string) => nota.split(UNION).map((x) => x.trim()).filter(Boolean)
export const tieneFrase = (nota: string, frase: string) => partes(nota).includes(frase)
/** Pone o quita la frase sin tocar lo demás que ya estaba escrito. */
export function alternarFrase(nota: string, frase: string): string {
  const p = partes(nota)
  const nueva = (p.includes(frase) ? p.filter((x) => x !== frase) : [...p, frase]).join(UNION)
  return nueva.length > MAX_NOTA ? nota : nueva
}

import { pedir, revisarPuerta } from './local'
import { LOCAL } from './modo'

/** El servidor no respondió: se puede seguir en modo sin conexión. */
export const SIN_RED = Symbol('sin red')
export type Respuesta<T> = T | { error: string; codigo?: string } | typeof SIN_RED

export async function llamar<T extends object>(funcion: string, datos: object = {}): Promise<Respuesta<T>> {
  const r = LOCAL ? await pedir(funcion, datos) : undefined
  if (!r) return SIN_RED
  if (r.estado === 401) void revisarPuerta()
  return r.datos as T
}

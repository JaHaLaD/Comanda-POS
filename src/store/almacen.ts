import type { StateStorage } from 'zustand/middleware'

/**
 * Único punto de contacto con el almacenamiento. Para conectar Supabase basta con entregar otro
 * StateStorage (sus métodos pueden ser asíncronos) y cambiar `almacen` aquí.
 */
export const eventoSinEspacio = 'comanda:sin-espacio'

const almacenLocal: StateStorage = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      window.dispatchEvent(new Event(eventoSinEspacio))
    }
  },
  removeItem: (k) => localStorage.removeItem(k),
}

export const almacen: StateStorage = almacenLocal
export const CLAVE = 'comanda-pos'
const CLAVE_SESION = 'comanda-sesion'

export const leerSesion = () => sessionStorage.getItem(CLAVE_SESION)
export const guardarSesion = (id: string | null) =>
  id ? sessionStorage.setItem(CLAVE_SESION, id) : sessionStorage.removeItem(CLAVE_SESION)

/** El equipo está conectado a la nube: personas y PIN los valida el servidor. */
const CLAVE_VINCULO = 'comanda-vinculado'
const CLAVE_TOKEN = 'comanda-token'
const CLAVE_PREVIO = 'comanda-equipo-previo'
export const vinculado = () => localStorage.getItem(CLAVE_VINCULO) === 'si'
export const marcarVinculado = (v: boolean) => (v ? localStorage.setItem(CLAVE_VINCULO, 'si') : localStorage.removeItem(CLAVE_VINCULO))

/** A qué local pertenecen los datos de este equipo (solo con Comanda Servidor). */
const CLAVE_LOCAL = 'comanda-local'
export const leerLocal = () => localStorage.getItem(CLAVE_LOCAL)
export const guardarLocal = (id: string) => localStorage.setItem(CLAVE_LOCAL, id)
/** Borra de este equipo todo lo de Comanda. */
export function olvidarTodo(): void {
  for (const c of [localStorage, sessionStorage]) for (const k of Object.keys(c)) if (k.startsWith('comanda')) c.removeItem(k)
}

/** Prueba de que el servidor aceptó el PIN de quien usa esta pestaña. */
export const leerToken = () => sessionStorage.getItem(CLAVE_TOKEN)
export const guardarToken = (t: string | null) =>
  t ? sessionStorage.setItem(CLAVE_TOKEN, t) : sessionStorage.removeItem(CLAVE_TOKEN)

/** Personas y perfiles que había antes de vincular, para poder volver atrás. */
export const leerPrevio = () => localStorage.getItem(CLAVE_PREVIO)
export const guardarPrevio = (json: string | null) =>
  json ? localStorage.setItem(CLAVE_PREVIO, json) : localStorage.removeItem(CLAVE_PREVIO)

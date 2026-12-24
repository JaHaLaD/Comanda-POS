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

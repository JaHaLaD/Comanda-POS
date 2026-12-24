import { useEffect, useState, useSyncExternalStore } from 'react'

/** Hora actual que se refresca sola; mueve alertas, promociones y bloqueos de reserva. */
export function useAhora(cadaMs = 20_000): Date {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), cadaMs)
    return () => clearInterval(t)
  }, [cadaMs])
  return ahora
}

const suscribir = (f: () => void) => {
  window.addEventListener('hashchange', f)
  return () => window.removeEventListener('hashchange', f)
}
/** Rutas por hash: el botón «atrás» del celular funciona y no requiere configurar el servidor. */
export function useRuta(): string[] {
  const h = useSyncExternalStore(suscribir, () => window.location.hash)
  return h.replace(/^#\/?/, '').split('/').filter(Boolean)
}
export const ir = (ruta: string) => { window.location.hash = `/${ruta}` }

export function useEnLinea(): boolean {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener('online', f)
      window.addEventListener('offline', f)
      return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f) }
    },
    () => navigator.onLine,
  )
}

export function useTema(): [boolean, () => void] {
  const [oscuro, setOscuro] = useState(() => {
    const g = localStorage.getItem('comanda-tema')
    return g ? g === 'oscuro' : matchMedia('(prefers-color-scheme: dark)').matches
  })
  useEffect(() => { document.documentElement.classList.toggle('dark', oscuro) }, [oscuro])
  return [oscuro, () => { localStorage.setItem('comanda-tema', oscuro ? 'claro' : 'oscuro'); setOscuro(!oscuro) }]
}

import { FlaskConical } from 'lucide-react'
import { useLayoutEffect } from 'react'
import { usePuerta } from '../nube/local'
import { usePuede } from '../store'
import { ir } from '../ui/hooks'

/** Siempre a la vista mientras dura la práctica, en todas las pantallas. */
export function AvisoPractica() {
  const practica = usePuerta((p) => p.practica && p.estado === 'listo')
  const puede = usePuede()
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-practica', practica) }, [practica])
  if (!practica) return null
  const clase = 'sticky top-0 z-30 flex h-9 w-full items-center justify-center gap-2 bg-reservada px-3 text-sm font-bold text-reservada-tx'
  const texto = <><FlaskConical size={17} className="shrink-0" /> <span className="truncate">PRÁCTICA · nada de esto es real</span></>
  return puede('configurar') && puede('equipo')
    ? <button type="button" className={clase} onClick={() => ir('configuracion/practica')}>{texto}<span className="shrink-0 underline">Terminar</span></button>
    : <p className={clase}>{texto}</p>
}

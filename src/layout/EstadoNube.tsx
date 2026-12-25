import { Cloud, CloudAlert, CloudOff, CloudUpload, HardDrive } from 'lucide-react'
import { useConexion } from '../nube/sincronizar'
import { LOCAL } from '../nube/modo'
import { useStore } from '../store'
import { useEnLinea } from '../ui/hooks'
import { plural } from '../lib/formato'

/** Qué pasa con los datos de este equipo, en una palabra. */
export function useEstadoNube(): { Icono: typeof Cloud; texto: string; corto?: string; detalle: string; atencion?: boolean } | null {
  const enLinea = useEnLinea() || LOCAL
  const caida = LOCAL ? 'Sin servidor' : 'Sin internet'
  const { red, error } = useConexion()
  const { activa, soloLocal, cola } = useStore((s) => s.sinc)
  const n = cola.length
  const pendientes = plural(n, 'pendiente', 'pendientes')
  if (!activa) return enLinea ? null : { Icono: CloudOff, texto: 'Sin internet', detalle: 'Comanda sigue funcionando en este equipo' }
  if (soloLocal) return { Icono: HardDrive, texto: n ? `100% Local · ${pendientes}` : '100% Local', corto: n ? String(n) : undefined, detalle: 'Este equipo no envía ni recibe datos hasta que apagues Operación 100% Local' }
  if (!enLinea || !red) return { Icono: CloudOff, texto: n ? `${caida} · ${pendientes}` : caida, corto: n ? String(n) : undefined, detalle: 'Todo se guarda aquí y se envía solo cuando vuelva la conexión', atencion: true }
  if (error) return { Icono: CloudAlert, texto: n ? `Revisar · ${pendientes}` : 'Revisar', corto: n ? String(n) : undefined, detalle: error, atencion: true }
  if (n) return { Icono: CloudUpload, texto: pendientes, corto: String(n), detalle: LOCAL ? 'Enviando al servidor' : 'Enviando a la nube' }
  return { Icono: Cloud, texto: 'En línea', detalle: LOCAL ? 'Todo está guardado en el PC del local' : 'Todo está guardado en la nube' }
}

export function EstadoNube() {
  const e = useEstadoNube()
  if (!e) return null
  return (
    <span className={`flex shrink-0 items-center gap-1 text-sm font-semibold ${e.atencion ? 'text-peligro' : 'text-tinta2'}`} title={e.detalle}>
      <e.Icono size={18} />
      <span className="sr-only md:not-sr-only">{e.texto}</span>
      {e.corto && <span aria-hidden="true" className="cifra md:hidden">{e.corto}</span>}
    </span>
  )
}

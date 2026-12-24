import { useState } from 'react'
import { NOMBRE_AUTORIZACION } from '../../domain/permisos'
import type { PermisoAutorizacion } from '../../domain/types'
import { clp, fechaHora } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { Lista, Pagina, Vacio } from '../../ui/kit'

export function Auditoria() {
  const s = useStore()
  const [filtro, setFiltro] = useState('')
  const lista = s.autorizaciones.filter((a) => !filtro || a.permiso === filtro)
  return (
    <Pagina titulo="Autorizaciones" bajada="Quién pidió, quién aprobó y qué se hizo. También quedan los intentos con PIN incorrecto.">
      <Lista etiqueta="Mostrar" className="max-w-xs" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
        <option value="">Todas</option>
        {(Object.keys(NOMBRE_AUTORIZACION) as PermisoAutorizacion[]).map((p) => <option key={p} value={p}>{NOMBRE_AUTORIZACION[p]}</option>)}
      </Lista>
      {lista.length ? (
        <ul className="divide-y divide-linea rounded-2xl bg-panel px-4 sm:px-5">
          {lista.slice(0, 200).map((a) => (
            <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_auto]">
              <span><strong>{NOMBRE_AUTORIZACION[a.permiso]}</strong>{a.resultado === 'rechazada' ? <strong className="text-peligro"> · PIN rechazado</strong> : !a.usada && <span className="text-tinta2"> · aprobada, sin aplicar</span>}<span className="block text-tinta2">{a.detalle}</span></span>
              <span className="cifra text-sm sm:text-right">{a.monto !== undefined && <strong className="block text-base">{clp(a.monto)}</strong>}{fechaHora(a.fecha)}<span className="block text-tinta2">Pidió {nombreUsuario(s, a.solicitaId)} · {a.resultado === 'aprobada' ? 'aprobó' : 'intentó'} {nombreUsuario(s, a.apruebaId)}</span></span>
            </li>
          ))}
        </ul>
      ) : <Vacio>Aún no hay autorizaciones registradas.</Vacio>}
    </Pagina>
  )
}

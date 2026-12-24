import { useState } from 'react'
import { NOMBRE_AUTORIZACION } from '../../domain/permisos'
import type { PermisoAutorizacion } from '../../domain/types'
import { clp, fechaHora } from '../../lib/formato'
import { nombreUsuario, useStore } from '../../store'
import { Boton, Lista, Pagina, Vacio } from '../../ui/kit'

export function Auditoria() {
  const s = useStore()
  const [filtro, setFiltro] = useState('')
  const lista = s.autorizaciones.filter((a) => !filtro || (filtro === 'revisar' ? a.sinConexion && !a.revisadaPor : a.permiso === filtro))
  return (
    <Pagina titulo="Autorizaciones" bajada="Quién pidió, quién aprobó y qué se hizo. También quedan los intentos con PIN incorrecto.">
      <Lista etiqueta="Mostrar" className="max-w-xs" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
        <option value="">Todas</option>
        <option value="revisar">Sin internet, por revisar</option>
        {(Object.keys(NOMBRE_AUTORIZACION) as PermisoAutorizacion[]).map((p) => <option key={p} value={p}>{NOMBRE_AUTORIZACION[p]}</option>)}
      </Lista>
      {lista.length ? (
        <ul className="divide-y divide-linea rounded-2xl bg-panel px-4 sm:px-5">
          {lista.slice(0, 200).map((a) => (
            <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_auto]">
              <span><strong>{NOMBRE_AUTORIZACION[a.permiso]}</strong>{a.resultado === 'rechazada' ? <strong className="text-peligro"> · PIN rechazado</strong> : !a.usada && <span className="text-tinta2"> · aprobada, sin aplicar</span>}<span className="block text-tinta2">{a.detalle}</span>
                {a.sinConexion && (a.revisadaPor
                  ? <span className="block text-sm text-tinta2">Sin internet · revisó {nombreUsuario(s, a.revisadaPor)}</span>
                  : <span className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-peligro">Sin internet, por revisar <Boton tam="sm" variante="borde" onClick={() => s.marcarRevisada(a.id)}>Marcar revisada</Boton></span>)}</span>
              <span className="cifra text-sm sm:text-right">{a.monto !== undefined && <strong className="block text-base">{clp(a.monto)}</strong>}{fechaHora(a.fecha)}<span className="block text-tinta2">Pidió {nombreUsuario(s, a.solicitaId)} · {a.resultado === 'aprobada' ? 'aprobó' : 'intentó'} {nombreUsuario(s, a.apruebaId)}</span></span>
            </li>
          ))}
        </ul>
      ) : <Vacio>Aún no hay autorizaciones registradas.</Vacio>}
    </Pagina>
  )
}

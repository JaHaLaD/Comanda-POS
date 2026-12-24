import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { create } from 'zustand'
import { NOMBRE_AUTORIZACION, puede } from '../domain/permisos'
import type { PermisoAutorizacion } from '../domain/types'
import { autorizar } from '../nube/equipo'
import { clp } from '../lib/formato'
import { nombreUsuario, useStore } from '../store'
import { Chip, Modal } from './kit'
import { PinPad } from './PinPad'

interface Solicitud { permiso: PermisoAutorizacion; detalle: string; monto?: number }
const useSolicitud = create<{ actual: (Solicitud & { resolver: (id: string | null) => void }) | null }>(() => ({ actual: null }))

/** Abre el teclado de autorización. Devuelve el id de un solo uso, o null si se canceló. */
export const pedirAutorizacion = (s: Solicitud) =>
  new Promise<string | null>((resolver) => useSolicitud.setState({ actual: { ...s, resolver } }))

export function CapaAutorizacion() {
  const actual = useSolicitud((s) => s.actual)
  return actual && <Dialogo key={actual.detalle} {...actual} />
}

function Dialogo({ permiso, detalle, monto, resolver }: Solicitud & { resolver: (id: string | null) => void }) {
  const estado = useStore()
  const aprobadores = estado.usuarios.filter((u) => puede(u, estado.perfiles, permiso))
  const [quien, setQuien] = useState(aprobadores.find((u) => u.id === estado.usuarioId)?.id ?? aprobadores[0]?.id)
  const terminar = (id: string | null) => {
    useSolicitud.setState({ actual: null })
    resolver(id)
  }
  return (
    <Modal
      ancho="max-w-md" onCerrar={() => terminar(null)}
      titulo={<span className="flex items-center gap-2"><ShieldCheck /> {NOMBRE_AUTORIZACION[permiso]}</span>}
      bajada={<>{detalle}{monto !== undefined && <strong className="cifra text-tinta"> · {clp(monto)}</strong>}</>}
    >
      <p className="mb-3 text-sm text-tinta2">Solicita <strong className="text-tinta">{nombreUsuario(estado, estado.usuarioId ?? '')}</strong></p>
      <p className="mb-2 text-sm font-semibold">¿Quién aprueba?</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {aprobadores.map((u) => <Chip key={u.id} activo={u.id === quien} onClick={() => setQuien(u.id)}>{u.nombre}</Chip>)}
      </div>
      {quien ? (
        <PinPad
          key={quien}
          onCompleto={async (pin) => {
            const r = await autorizar({ permiso, detalle, monto }, quien, pin)
            if ('error' in r) return r.error
            terminar(r.id)
          }}
        />
      ) : <p className="text-peligro">Nadie en el equipo tiene permiso para aprobar esto. Revísalo en Equipo.</p>}
    </Modal>
  )
}

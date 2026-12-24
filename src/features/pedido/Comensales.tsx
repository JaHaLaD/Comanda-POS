import { UserMinus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { activos, saldos } from '../../domain/cuenta'
import type { Comensal, Cuenta } from '../../domain/types'
import { clp } from '../../lib/formato'
import { useStore } from '../../store'
import { avisar, resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Modal } from '../../ui/kit'

export function Comensales({ cuenta, onCerrar }: { cuenta: Cuenta; onCerrar: () => void }) {
  const { agregarComensal, renombrarComensal, retirarComensal, asignarPadrino } = useStore()
  const [debe, setDebe] = useState<Comensal | null>(null)
  const s = saldos(cuenta)
  const gente = activos(cuenta)

  const retirar = (c: Comensal) => {
    const e = retirarComensal(cuenta.id, c.id)
    if (e === 'deuda') setDebe(c)
    else resultado(e, `${c.nombre} se retiró`)
  }
  if (debe)
    return (
      <Modal titulo={`${debe.nombre} tiene consumo pendiente`} bajada={`Debe ${clp(s[debe.id] ?? 0)}. ¿Cómo lo resolvemos?`} onCerrar={() => setDebe(null)} ancho="max-w-md">
        <Boton tam="lg" className="w-full" onClick={() => ir(`cobro/${cuenta.id}/personas`)}>Pagar ahora su parte</Boton>
        <p className="mt-5 mb-2 font-semibold">O lo invita un padrino:</p>
        <div className="grid gap-2">
          {gente.filter((c) => c.id !== debe.id).map((c) => (
            <Boton key={c.id} variante="borde" onClick={() => {
              asignarPadrino(cuenta.id, debe.id, c.id)
              if (resultado(retirarComensal(cuenta.id, debe.id), `${c.nombre} paga lo de ${debe.nombre}`)) setDebe(null)
            }}>{c.nombre} paga lo suyo</Boton>
          ))}
        </div>
      </Modal>
    )
  return (
    <Modal
      titulo="Comensales" bajada="Suma o retira personas cuando quieras. El aforo se actualiza solo." onCerrar={onCerrar}
      pie={<Boton variante="borde" tam="lg" className="w-full" onClick={() => { agregarComensal(cuenta.id); avisar('Comensal agregado') }}><UserPlus /> Sumar comensal</Boton>}
    >
      <ul className="space-y-2">
        {gente.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <input aria-label="Nombre o apodo" defaultValue={c.nombre} maxLength={24} onBlur={(e) => renombrarComensal(cuenta.id, c.id, e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3 font-semibold" />
            <span className="cifra w-20 text-right text-sm text-tinta2">{clp(s[c.id] ?? 0)}</span>
            <Boton variante="suave" onClick={() => retirar(c)} aria-label={`Retirar a ${c.nombre}`}><UserMinus size={20} /></Boton>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

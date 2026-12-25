import { Link2, UserMinus, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { activos, saldos } from '../../domain/cuenta'
import type { Comensal, Cuenta } from '../../domain/types'
import { clp, plural } from '../../lib/formato'
import { useStore } from '../../store'
import { avisar, resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Modal } from '../../ui/kit'
import { Punto } from '../../ui/Tonos'
import type { Union } from '../../domain/union'
import { UnirMesas, useUnion } from '../mesas/UnirMesas'

export function Comensales({ cuenta, onCerrar }: { cuenta: Cuenta; onCerrar: () => void }) {
  const { agregarComensal, renombrarComensal, retirarComensal, asignarPadrino, sumarMesas, devolverMesa, mesas } = useStore()
  const [debe, setDebe] = useState<Comensal | null>(null)
  const s = saldos(cuenta)
  const gente = activos(cuenta)
  const [union, setUnion] = useState<Union>({})
  const mesa = mesas.find((m) => m.id === cuenta.mesaId)
  const u = useUnion(mesa, gente.length, union, cuenta)
  const prestadas = [...new Set(cuenta.prestamos?.map((p) => p.mesaId))].map((id) => {
    const ps = cuenta.prestamos!.filter((p) => p.mesaId === id)
    return { id, nombre: mesas.find((m) => m.id === id)?.nombre ?? '', mesas: ps.reduce((a, p) => a + p.mesas, 0), sillas: ps.reduce((a, p) => a + p.sillas, 0) }
  })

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
      {mesa && u.falta && (
        <div className="mb-4 space-y-2">
          <UnirMesas u={u} mesa={mesa} personas={gente.length} union={union} onCambio={setUnion} />
          {Object.values(union).some(Boolean) && <Boton className="w-full" onClick={() => { if (resultado(sumarMesas(cuenta.id, union), 'Mesas unidas')) setUnion({}) }}><Link2 size={20} /> Unir mesas</Boton>}
        </div>
      )}
      {prestadas.length > 0 && (
        <ul className="mb-4 space-y-2" aria-label="Mesas unidas">
          {prestadas.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-xl bg-suave py-2 pr-2 pl-3">
              <Link2 size={20} className="shrink-0" />
              <span className="min-w-0 flex-1"><strong className="block">{p.nombre}</strong><span className="block text-sm text-tinta2">{plural(p.mesas, 'mesa', 'mesas')} · {plural(p.sillas, 'silla', 'sillas')}</span></span>
              <Boton variante="borde" tam="sm" onClick={() => { devolverMesa(cuenta.id, p.id); avisar('Mesa devuelta') }}>Devolver</Boton>
            </li>
          ))}
        </ul>
      )}
      <ul className="space-y-2">
        {gente.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <Punto cuenta={cuenta} id={c.id} />
            <input aria-label="Nombre o apodo" defaultValue={c.nombre} maxLength={24} onBlur={(e) => renombrarComensal(cuenta.id, c.id, e.target.value)} className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-linea bg-panel px-3 font-semibold" />
            <span className="cifra w-20 text-right text-sm text-tinta2">{clp(s[c.id] ?? 0)}</span>
            <Boton variante="suave" onClick={() => retirar(c)} aria-label={`Retirar a ${c.nombre}`}><UserMinus size={20} /></Boton>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

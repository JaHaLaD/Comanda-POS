import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { ocupacion } from '../../domain/mesas'
import { useStore } from '../../store'
import { resultado } from '../../ui/avisos'
import { ir } from '../../ui/hooks'
import { Boton, Contador, Modal } from '../../ui/kit'
import type { Union } from '../../domain/union'
import { UnirMesas, useUnion } from './UnirMesas'
import type { MesaViva } from './useSalon'

export function AbrirMesa({ m, onCerrar }: { m: MesaViva; onCerrar: () => void }) {
  const { abrirMesa, cuentas, config } = useStore()
  const [nombres, setNombres] = useState<string[]>(['', ''])
  const n = nombres.length
  const [union, setUnion] = useState<Union>({})
  const u = useUnion(m.mesa, n, union)
  const une = u.falta && Object.values(union).some(Boolean)
  const cambiar = (k: number) => setNombres((v) => Array.from({ length: Math.min(60, Math.max(1, k)) }, (_, i) => v[i] ?? ''))
  const quedan = config.aforoMaximo - ocupacion(cuentas)
  const supera = n > quedan
  const abrir = () => {
    const r = abrirMesa(m.mesa.id, nombres, undefined, une ? union : {})
    if ('error' in r) resultado(r.error)
    else ir(`cuenta/${r.id}`)
  }
  return (
    <Modal
      titulo={`Abrir ${m.nombre}`} onCerrar={onCerrar}
      pie={<Boton tam="lg" className="w-full" onClick={abrir}>{supera ? 'Abrir aunque supere el aforo' : une ? 'Unir y abrir mesa' : u.falta && u.cerca.length ? 'Abrir sin unir mesas' : 'Abrir mesa y tomar pedido'}</Boton>}
    >
      <h3 className="mb-2 text-center text-lg">¿Cuántas personas son?</h3>
      <div className="flex justify-center"><Contador grande etiqueta="Personas" valor={n} onMenos={() => cambiar(n - 1)} onMas={() => cambiar(n + 1)} /></div>
      {supera && <p role="alert" className="mt-3 rounded-xl bg-peligro-suave p-3 font-semibold text-peligro">Quedan {Math.max(0, quedan)} cupos del aforo máximo ({config.aforoMaximo}).</p>}
      {u.falta && <div className="mt-4"><UnirMesas u={u} mesa={m.mesa} personas={n} union={union} onCambio={setUnion} /></div>}
      <div className="mt-5 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3>Nombre o apodo <span className="font-normal text-tinta2">(opcional)</span></h3>
        <Boton variante="suave" tam="sm" onClick={() => setNombres((v) => v.map((x, i) => x.trim() || `Comensal ${i + 1}`))}><Sparkles size={18} /> Autorrellenar</Boton>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {nombres.map((v, i) => (
          <input
            key={i} aria-label={`Nombre del comensal ${i + 1}`} placeholder={`Comensal ${i + 1}`} value={v} maxLength={24}
            onChange={(e) => setNombres((x) => x.map((y, j) => (j === i ? e.target.value : y)))}
            className="min-h-12 w-full rounded-xl border-2 border-linea bg-panel px-3"
          />
        ))}
      </div>
    </Modal>
  )
}

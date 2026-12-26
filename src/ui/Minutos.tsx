import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'

/** Con botones para afinar, o se escribe el número. */
export function Minutos({ etiqueta, valor, onValor }: { etiqueta: string; valor: number; onValor: (n: number) => void }) {
  const [v, setV] = useState(String(valor))
  const boton = 'grid size-11 shrink-0 place-items-center rounded-xl bg-suave active:scale-95'
  return (
    <div role="group" aria-label={etiqueta} className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label="Un minuto menos" className={boton} onClick={() => onValor(valor - 1)}><Minus size={18} /></button>
      <input aria-label={`${etiqueta} (minutos)`} inputMode="numeric" value={v} maxLength={3} onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))}
        onBlur={() => { if (v && Number(v) !== valor) onValor(Number(v)); setV(String(valor)) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="cifra h-11 w-13 rounded-xl border-2 border-linea bg-panel text-center font-bold" />
      <button type="button" aria-label="Un minuto más" className={boton} onClick={() => onValor(valor + 1)}><Plus size={18} /></button>
    </div>
  )
}

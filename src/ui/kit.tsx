import { Minus, Plus, X } from 'lucide-react'
import { leerDecimal } from '../lib/formato'
import {
  useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from 'react'

type Variante = 'primario' | 'borde' | 'suave' | 'peligro' | 'cuenta'
const VARIANTES: Record<Variante, string> = {
  primario: 'bg-accion text-accion-tx',
  borde: 'border-2 border-linea bg-panel text-tinta',
  suave: 'bg-suave text-tinta',
  peligro: 'bg-peligro-suave text-peligro',
  cuenta: 'bg-cuenta text-cuenta-tx',
}
const TAMANOS = { sm: 'min-h-10 px-3 text-sm', md: 'min-h-12 px-4 text-base', lg: 'min-h-16 px-5 text-lg' }

export function Boton({
  variante = 'primario', tam = 'md', className = '', ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; tam?: keyof typeof TAMANOS }) {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[.98] disabled:opacity-45 disabled:active:scale-100 ${VARIANTES[variante]} ${TAMANOS[tam]} ${className}`}
      {...p}
    />
  )
}

export function BotonIcono({ titulo, className = '', children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { titulo: string }) {
  return (
    <button
      type="button" aria-label={titulo} title={titulo}
      className={`grid size-11 shrink-0 place-items-center rounded-xl text-tinta2 transition hover:bg-suave hover:text-tinta active:scale-95 disabled:opacity-40 ${className}`}
      {...p}
    >
      {children}
    </button>
  )
}

/** Diálogo nativo: trae foco atrapado, Escape y capa superior sin librerías. */
export function Modal({
  titulo, onCerrar, children, pie, ancho = 'max-w-lg', hoja = false, bajada,
}: {
  titulo: ReactNode; onCerrar: () => void; children: ReactNode; pie?: ReactNode; ancho?: string; hoja?: boolean; bajada?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onCerrar() }}
      onMouseDown={(e) => { if (e.target === ref.current) onCerrar() }}
      className={`anim-subir fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full overflow-hidden rounded-t-3xl bg-panel ${ancho} ${hoja ? '' : 'sm:inset-0 sm:m-auto sm:h-fit sm:rounded-3xl'}`}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-start gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id={id} className="text-xl leading-tight">{titulo}</h2>
            {bajada && <p className="mt-1 text-sm text-tinta2">{bajada}</p>}
          </div>
          <BotonIcono titulo="Cerrar" onClick={onCerrar} className="-mt-1.5 -mr-2"><X /></BotonIcono>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
        {pie && <footer className="border-t border-linea px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{pie}</footer>}
      </div>
    </dialog>
  )
}

const CAJA = 'w-full rounded-xl border-2 border-linea bg-panel px-3 min-h-12 text-tinta placeholder:text-tinta2/70'

export function Campo({ etiqueta, ayuda, className = '', ...p }: InputHTMLAttributes<HTMLInputElement> & { etiqueta: string; ayuda?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-sm font-semibold">{etiqueta}</span>
      <input className={CAJA} {...p} />
      {ayuda && <span className="mt-1 block text-sm text-tinta2">{ayuda}</span>}
    </label>
  )
}

/** Campo de enteros: acepta vacío mientras se escribe. */
export function CampoNumero({
  valor, onValor, ...p
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { etiqueta: string; ayuda?: string; valor: number; onValor: (n: number) => void }) {
  return (
    <Campo
      {...p} inputMode="numeric" className={`cifra ${p.className ?? ''}`} value={valor === 0 ? '' : valor.toLocaleString('es-CL')} placeholder={p.placeholder ?? '0'}
      onChange={(e) => onValor(Math.min(999_999_999, Number(e.target.value.replace(/\D/g, ''))))}
    />
  )
}

/** Texto libre mientras se escribe, para poder poner la coma; vuelve al número cuando cambia desde afuera. */
export function useDecimal(valor: number, onValor: (n: number) => void) {
  const ver = (n: number) => (n ? n.toLocaleString('es-CL', { maximumFractionDigits: 3 }) : '')
  const [texto, setTexto] = useState(() => ver(valor))
  const [visto, setVisto] = useState(valor)
  if (visto !== valor) { setVisto(valor); if (Math.abs(leerDecimal(texto) - valor) > 0.0005) setTexto(ver(valor)) }
  return { value: texto, inputMode: 'decimal' as const, onChange: (e: { target: { value: string } }) => { const t = e.target.value.replace(/[^\d.,]/g, ''); setTexto(t); onValor(leerDecimal(t)) }, onBlur: () => setTexto(ver(valor)) }
}
export function CampoDecimal({ valor, onValor, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { etiqueta: string; ayuda?: string; valor: number; onValor: (n: number) => void }) {
  return <Campo placeholder="0" {...p} {...useDecimal(valor, onValor)} className={`cifra ${p.className ?? ''}`} />
}

export function Lista({ etiqueta, className = '', children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { etiqueta: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-sm font-semibold">{etiqueta}</span>
      <select className={CAJA} {...p}>{children}</select>
    </label>
  )
}

export function Interruptor({ activo, onCambio, titulo, detalle, disabled }: {
  activo: boolean; onCambio: (v: boolean) => void; titulo: string; detalle?: string; disabled?: boolean
}) {
  return (
    <button
      type="button" role="switch" aria-checked={activo} disabled={disabled} onClick={() => onCambio(!activo)}
      className="flex w-full items-center gap-4 rounded-xl py-2.5 text-left disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{titulo}</span>
        {detalle && <span className="block text-sm text-tinta2">{detalle}</span>}
      </span>
      <span className={`relative h-8 w-14 shrink-0 rounded-full border-2 transition ${activo ? 'border-libre-borde bg-libre-borde' : 'border-linea bg-suave'}`}>
        <span className={`absolute top-0.5 size-6 rounded-full transition-all ${activo ? 'left-[26px] bg-white' : 'left-0.5 bg-tinta2'}`} />
      </span>
    </button>
  )
}

export function Segmentos<T extends string>({ valor, onCambio, opciones, etiqueta, className = '' }: {
  valor: T; onCambio: (v: T) => void; opciones: { id: T; nombre: ReactNode }[]; etiqueta: string; className?: string
}) {
  return (
    <div role="group" aria-label={etiqueta} className={`sin-barra flex gap-1 overflow-x-auto rounded-2xl bg-suave p-1 ${className}`}>
      {opciones.map((o) => (
        <button
          key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => onCambio(o.id)}
          className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition ${valor === o.id ? 'bg-accion text-accion-tx' : 'text-tinta2 hover:text-tinta'}`}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

export function Chip({ activo, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { activo?: boolean }) {
  return (
    <button
      type="button" aria-pressed={activo}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-4 font-semibold whitespace-nowrap transition active:scale-95 disabled:opacity-40 ${activo ? 'border-accion bg-accion text-accion-tx' : 'border-linea bg-panel text-tinta'} ${className}`}
      {...p}
    />
  )
}

export function Contador({ valor, onMenos, onMas, etiqueta, grande }: {
  valor: number; onMenos: () => void; onMas: () => void; etiqueta: string; grande?: boolean
}) {
  const t = grande ? 'size-16' : 'size-10'
  return (
    <div className="flex items-center" role="group" aria-label={etiqueta}>
      <button type="button" aria-label="Quitar uno" onClick={onMenos} className={`grid ${t} place-items-center rounded-xl bg-suave active:scale-95`}><Minus size={grande ? 28 : 18} /></button>
      <span aria-live="polite" className={`cifra text-center font-bold ${grande ? 'w-24 text-5xl' : 'w-9 text-lg'}`}>{valor}</span>
      <button type="button" aria-label="Agregar uno" onClick={onMas} className={`grid ${t} place-items-center rounded-xl bg-suave active:scale-95`}><Plus size={grande ? 28 : 18} /></button>
    </div>
  )
}

export const Panel = ({ titulo, accion, children, className = '', bajada }: {
  titulo?: ReactNode; accion?: ReactNode; children: ReactNode; className?: string; bajada?: ReactNode
}) => (
  <section className={`rounded-2xl bg-panel p-4 sm:p-5 ${className}`}>
    {(titulo || accion) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg">{titulo}</h2>
          {bajada && <p className="text-sm text-tinta2">{bajada}</p>}
        </div>
        {accion}
      </div>
    )}
    {children}
  </section>
)

export const Vacio = ({ children, accion }: { children: ReactNode; accion?: ReactNode }) => (
  <div className="grid place-items-center gap-3 rounded-2xl border-2 border-dashed border-linea px-4 py-10 text-center text-tinta2">
    <p>{children}</p>{accion}
  </div>
)

export const Pagina = ({ titulo, bajada, accion, children }: { titulo: string; bajada?: string; accion?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl">{titulo}</h1>
        {bajada && <p className="max-w-prose text-tinta2">{bajada}</p>}
      </div>
      {accion}
    </div>
    {children}
  </div>
)

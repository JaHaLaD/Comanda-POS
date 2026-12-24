import { Delete } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** Teclado de 6 dígitos. onCompleto devuelve el error a mostrar, o undefined si el PIN fue aceptado. */
export function PinPad({ onCompleto }: { onCompleto: (pin: string) => string | undefined | Promise<string | undefined> }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string>()
  const actual = useRef('')
  const [esperando, setEsperando] = useState(false)
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])

  const pulsar = (d: string) => {
    if (actual.current.length >= 6) return
    actual.current += d
    setPin(actual.current)
    setError(undefined)
    if (actual.current.length < 6) return
    const completo = actual.current
    // Deja ver el sexto punto antes de responder.
    setTimeout(async () => {
      setEsperando(true)
      const e = await Promise.resolve(onCompleto(completo)).catch(() => 'No se pudo comprobar el PIN. Intenta de nuevo.')
      if (!vivo.current) return
      setEsperando(false)
      actual.current = ''
      setPin('')
      setError(e)
    }, 90)
  }
  const borrar = () => {
    if (actual.current.length >= 6) return
    actual.current = actual.current.slice(0, -1)
    setPin(actual.current)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) pulsar(e.key)
      else if (e.key === 'Backspace') borrar()
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  })

  return (
    <div className="mx-auto w-full max-w-xs">
      <div className="mb-2 flex justify-center gap-3 py-2" role="img" aria-label={`${pin.length} de 6 dígitos ingresados`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`size-4 rounded-full border-2 ${i < pin.length ? 'border-tinta bg-tinta' : 'border-tinta2'}`} />
        ))}
      </div>
      <p role="alert" className="mb-2 min-h-6 text-center text-sm font-semibold text-peligro">{esperando ? <span className="text-tinta2">Comprobando…</span> : error}</p>
      <div className="grid grid-cols-3 gap-2">
        {[...'123456789'].map((d) => <Tecla key={d} onClick={() => pulsar(d)}>{d}</Tecla>)}
        <span />
        <Tecla onClick={() => pulsar('0')}>0</Tecla>
        <Tecla onClick={borrar} etiqueta="Borrar"><Delete className="mx-auto" /></Tecla>
      </div>
    </div>
  )
}

const Tecla = ({ children, onClick, etiqueta }: { children: React.ReactNode; onClick: () => void; etiqueta?: string }) => (
  <button type="button" aria-label={etiqueta} onClick={onClick} className="h-16 rounded-2xl bg-suave text-2xl font-bold active:scale-95 active:bg-linea">
    {children}
  </button>
)

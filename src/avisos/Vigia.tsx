import { BellRing, ChevronDown, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { avisosPara, visto, type Aviso } from '../domain/avisos'
import type { Usuario } from '../domain/types'
import { plural } from '../lib/formato'
import { useStore } from '../store'
import { ir, useAhora } from '../ui/hooks'
import { atender, despertarAudio, llamarAtencion, puente, traerAtendidos, useEquipo } from './equipo'

const FUGAZ_MS = 8000
/** Después de este rato el cartel se encoge, para no tapar el encabezado. */
const GRANDE_MS = 10_000
const idDe = (a: Aviso) => `${a.tipo}|${a.clave}`

/** Muestra y hace sonar lo que le toca a quien está usando este equipo. */
export function Vigia({ usuario }: { usuario: Usuario }) {
  const [config, estaciones, cuentas, comandas, mesas] = [useStore((s) => s.config), useStore((s) => s.estaciones), useStore((s) => s.cuentas), useStore((s) => s.comandas), useStore((s) => s.mesas)]
  const { atendidos, sinEstaciones } = useEquipo()
  const ahora = useAhora(5000)
  const avisos = useMemo(() => avisosPara({ config, estaciones, cuentas, comandas, mesas }, usuario, ahora), [config, estaciones, cuentas, comandas, mesas, usuario, ahora])
  const vigentes = avisos.filter((a) => !visto(atendidos, a.clave, a.desde) && !(a.estacionId && sinEstaciones.includes(a.estacionId)))
    .sort((a, b) => (a.desde < b.desde ? -1 : 1))
  useEffect(() => { puente?.mostrando(true); return () => puente?.mostrando(false) }, [])

  const sonados = useRef(new Map<string, string>())
  useEffect(() => {
    const nuevos = vigentes.filter((a) => (sonados.current.get(idDe(a)) ?? '') < a.desde)
    for (const a of nuevos) sonados.current.set(idDe(a), a.desde)
    // Varios a la vez suenan una sola vez.
    if (nuevos.length) llamarAtencion()
  })
  // Una comanda nueva ya se ve en Producción: el cartel se va solo.
  useEffect(() => {
    const f = vigentes.filter((a) => a.tipo === 'comanda')
    if (!f.length) return
    const t = setTimeout(() => atender(f), FUGAZ_MS)
    return () => clearTimeout(t)
  }, [vigentes.map(idDe).join()])
  return vigentes.length ? <Cartel avisos={vigentes} /> : null
}

function Cartel({ avisos }: { avisos: Aviso[] }) {
  const [abierto, setAbierto] = useState(false)
  const [chico, setChico] = useState(false)
  const cual = avisos.map((a) => idDe(a) + a.desde).join()
  const [visto, setVisto] = useState('')
  // Solo lo nuevo lo vuelve a agrandar; responder uno no.
  if (visto !== cual) {
    const antes = visto.split(',')
    setVisto(cual)
    if (cual.split(',').some((x) => !antes.includes(x))) setChico(false)
  }
  useEffect(() => {
    if (chico || abierto) return
    const t = setTimeout(() => setChico(true), GRANDE_MS)
    return () => clearTimeout(t)
  }, [chico, abierto, cual])
  if (chico && !abierto) return (
    <section aria-label="Avisos" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(4rem+var(--aviso))] z-40 flex justify-center">
      <button type="button" onClick={() => { setChico(false); setAbierto(true) }} aria-label={`${plural(avisos.length, 'aviso', 'avisos')} sin responder`} className="cifra pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-b-2xl border-2 border-t-0 border-libre-borde bg-panel px-4 font-bold text-libre-tx shadow-lg">
        <BellRing size={20} /> {avisos.length}
      </button>
    </section>
  )
  const ver = abierto ? avisos : avisos.slice(-1)
  const abrir = (a: Aviso) => { atender(avisos.filter((x) => x.ruta === a.ruta)); setAbierto(false); ir(a.ruta) }
  return (
    <section aria-label="Avisos" role="status" className="pointer-events-none fixed inset-x-0 top-(--aviso) z-40 flex justify-center p-1.5">
      <div className="anim-subir pointer-events-auto max-h-[70dvh] w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-libre-borde bg-panel shadow-xl">
        <ul className="divide-y divide-linea">
          {ver.map((a) => (
            <li key={idDe(a)} className="flex items-center gap-2 p-1.5">
              <button type="button" onClick={() => abrir(a)} className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left active:bg-suave">
                <BellRing size={22} className="shrink-0 text-libre-tx" />
                <span className="min-w-0"><strong className="block truncate leading-tight">{a.titulo}</strong><span className="block truncate text-sm text-tinta2">{a.texto}</span></span>
              </button>
              <button type="button" onClick={() => atender([a])} className="min-h-12 shrink-0 rounded-xl bg-accion px-3 font-bold text-accion-tx active:scale-95">Ya voy</button>
            </li>
          ))}
        </ul>
        {avisos.length > 1 && (
          <div className="flex border-t border-linea text-sm font-bold">
            <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)} className="flex min-h-11 flex-1 items-center justify-center gap-1.5">
              <ChevronDown size={18} className={abierto ? 'rotate-180' : ''} /> {abierto ? 'Ver menos' : `Ver ${avisos.length - 1} más`}
            </button>
            <button type="button" onClick={() => { atender(avisos); setAbierto(false) }} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 border-l border-linea"><X size={18} /> Atender todos</button>
          </div>
        )}
      </div>
    </section>
  )
}

/** Lo que cada equipo necesita aunque no haya nadie adentro: el primer toque habilita el sonido, y la app sigue escuchando. */
export function usePreparar(usuarioId: string | undefined): void {
  const { sonido, tono, vibrar, pantalla, sinEstaciones } = useEquipo()
  useEffect(() => {
    window.addEventListener('pointerdown', despertarAudio)
    return () => window.removeEventListener('pointerdown', despertarAudio)
  }, [])
  useEffect(() => { puente?.ajustar(JSON.stringify({ sonido, tono, vibrar, pantalla, sinEstaciones })) }, [sonido, tono, vibrar, pantalla, sinEstaciones])
  useEffect(() => { if (usuarioId) puente?.turno(true) }, [usuarioId])
  useEffect(() => {
    if (!puente) return
    const f = () => { if (document.visibilityState === 'visible') traerAtendidos() }
    f()
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  // La pantalla no se apaga mientras alguien trabaja. El navegador lo suelta al cambiar de app: hay que pedirlo de nuevo.
  useEffect(() => {
    if (puente || !pantalla || !usuarioId || !('wakeLock' in navigator)) return
    let vigente = true
    let candado: WakeLockSentinel | undefined
    const pedir = async () => {
      if (document.visibilityState !== 'visible' || (candado && !candado.released)) return
      try { const c = await navigator.wakeLock.request('screen'); if (vigente) candado = c; else void c.release() } catch { /* con batería baja el teléfono puede negarse */ }
    }
    void pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { vigente = false; document.removeEventListener('visibilitychange', pedir); void candado?.release() }
  }, [pantalla, usuarioId])
}

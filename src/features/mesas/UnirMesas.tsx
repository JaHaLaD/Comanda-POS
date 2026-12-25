import { Armchair, Link2 } from 'lucide-react'
import { useState } from 'react'
import { grupoDe } from '../../domain/mesas'
import type { Cuenta, Mesa } from '../../domain/types'
import { disponible, puestos, sillasCon, sugerir, vecinas, type Union } from '../../domain/union'
import { plural } from '../../lib/formato'
import { useStore } from '../../store'
import { useAhora } from '../../ui/hooks'
import { Boton } from '../../ui/kit'

/** Cuántos caben con lo elegido y qué vecinas pueden prestar. */
export function useUnion(mesa: Mesa | undefined, personas: number, union: Union, cuenta?: Cuenta) {
  const s = useStore()
  const ahora = useAhora()
  const grupo = mesa ? grupoDe(mesa, s.mesas) : []
  const cerca = mesa ? vecinas(mesa, s, ahora) : []
  const cabe = (u: Union) => puestos(grupo, cuenta, s.cuentas, s.config, u, s.mesas)
  const sola = cabe({})
  // Con cualquier unión se ganan las cabeceras: solo faltan sillas por el resto.
  const unida = cerca.length ? cabe({ [cerca[0].id]: 1 }).maximo - sillasCon(disponible(cerca[0], s.cuentas), 1) : sola.maximo
  const sugerida = sugerir(Math.max(1, personas - unida), cerca, s.cuentas)
  return { cerca, cabe, sola, sugerida, falta: personas > sola.maximo, ...cabe(union) }
}

/** Aparece cuando hay más personas que puestos. */
export function UnirMesas({ u, mesa, personas, union, onCambio }: {
  u: ReturnType<typeof useUnion>; mesa: Mesa; personas: number; union: Union; onCambio: (u: Union) => void
}) {
  const { cuentas, mesas } = useStore()
  const elegidas = Object.values(union).some(Boolean)
  const [todas, setTodas] = useState(false)
  const visibles = u.cerca.filter((m, i) => todas || i < 3 || union[m.id])
  const nombre = (id: string) => mesas.find((m) => m.id === id)!.nombre
  const partes = (x: Union) => Object.entries(x).filter(([, n]) => n).map(([id, n]) => {
    const todas = n >= disponible(mesas.find((m) => m.id === id)!, cuentas).mesas
    return todas ? nombre(id) : `${plural(n, 'mesa', 'mesas')} de ${nombre(id)}`
  }).join(' y ')
  if (!u.cerca.length)
    return <p className="rounded-xl bg-suave p-3">Caben {u.sola.maximo} en {mesa.nombre} y no hay mesas libres cerca para unir.</p>
  const conSugerida = u.cabe(u.sugerida)
  return (
    <section aria-label="Unir una mesa cercana" className="anim-subir rounded-2xl border-2 border-tinta p-3">
      <h3 className="flex items-center gap-2"><Link2 size={20} className="shrink-0" /> Une una mesa cercana</h3>
      <p className="mb-3 text-sm text-tinta2">{u.sola.maximo === 1 ? 'Cabe 1 persona' : `Caben ${u.sola.maximo} personas`} y son {personas}. Al cerrar la cuenta, cada mesa vuelve a su lugar.</p>
      {!elegidas && (
        <Boton className="h-auto w-full py-2.5" onClick={() => onCambio(u.sugerida)}>
          <span>Unir {partes(u.sugerida)}<span className="block text-sm font-normal">hasta {conSugerida.maximo} personas</span></span>
        </Boton>
      )}
      {elegidas && (
        <p role="status" className={`rounded-xl p-3 font-semibold ${personas <= u.maximo ? 'bg-libre text-libre-tx' : 'bg-peligro-suave text-peligro'}`}>
          {personas <= u.maximo ? `Listo: caben hasta ${u.maximo}.` : `Caben ${u.maximo}: suma otra mesa.`}
          {personas <= u.maximo && personas > u.sillas && <span className="mt-0.5 flex items-center gap-1.5 font-normal"><Armchair size={17} className="shrink-0" /> Lleva {plural(personas - u.sillas, 'silla', 'sillas')} más para las cabeceras.</span>}
        </p>
      )}
      <ul className="mt-2 divide-y divide-linea">
        {visibles.map((m) => {
          const d = disponible(m, cuentas)
          const n = union[m.id] ?? 0
          return (
            <li key={m.id} className="py-2.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3"><strong>{m.nombre}</strong><span className="text-sm text-tinta2">{plural(d.mesas, 'mesa', 'mesas')} · {plural(d.sillas, 'silla', 'sillas')}</span></p>
              <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label={`Unir ${m.nombre}`}>
                {Array.from({ length: d.mesas }, (_, i) => i + 1).map((k) => (
                  <button
                    key={k} type="button" aria-pressed={n === k} onClick={() => onCambio({ ...union, [m.id]: n === k ? 0 : k })}
                    className={`min-h-11 rounded-xl border-2 px-3 py-1 text-sm font-semibold active:scale-95 ${n === k ? 'border-accion bg-accion text-accion-tx' : 'border-linea bg-panel'}`}
                  >
                    {k === d.mesas ? (d.mesas > 1 ? 'Completa' : 'Unir') : plural(k, 'mesa', 'mesas')} <span className="font-normal">+{plural(sillasCon(d, k), 'silla', 'sillas')}</span>
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {visibles.length < u.cerca.length && <Boton variante="suave" tam="sm" className="mt-1 w-full" onClick={() => setTodas(true)}>Ver {plural(u.cerca.length - visibles.length, 'mesa', 'mesas')} más</Boton>}
    </section>
  )
}

import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { entrar, refrescarEquipo } from '../../nube/equipo'
import { hora } from '../../lib/formato'
import { listaDePersonas } from '../../lib/version'
import { useStore } from '../../store'
import { PIN_PRUEBA } from '../../store/seed'
import { useTema } from '../../ui/hooks'
import { Boton } from '../../ui/kit'
import { PinPad } from '../../ui/PinPad'

export function Acceso() {
  useTema()
  const { usuarios, perfiles, turnos, config } = useStore()
  const [id, setId] = useState<string | null>(null)
  useEffect(() => { void refrescarEquipo() }, [])
  useEffect(() => { listaDePersonas(!id); return () => listaDePersonas(false) }, [id])
  const elegido = usuarios.find((u) => u.id === id)
  const turno = (u: string) => turnos.find((t) => t.usuarioId === u && !t.fin)

  return (
    <main className="grid min-h-[calc(100dvh-var(--aviso))] place-items-center p-4">
      <div className="ticket w-full max-w-lg rounded-t-3xl bg-panel px-5 pt-7 sm:px-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="./icono.svg" alt="" className="size-12" />
          <div>
            <p className="text-2xl leading-none font-extrabold [font-stretch:120%]">Comanda</p>
            <p className="text-tinta2">{config.nombreLocal}</p>
          </div>
        </div>
        {elegido ? (
          <div className="pb-8">
            <Boton variante="suave" tam="sm" onClick={() => setId(null)}><ArrowLeft size={18} /> Elegir otra persona</Boton>
            <h1 className="mt-4 text-center text-xl">{turno(elegido.id) ? 'Hola de nuevo' : 'Iniciar turno'}, {elegido.nombre.split(' ')[0]}</h1>
            <p className="mb-2 text-center text-tinta2">{turno(elegido.id) ? `Turno iniciado a las ${hora(turno(elegido.id)!.inicio)}` : 'Ingresa tu PIN de 6 dígitos'}</p>
            <PinPad key={elegido.id} onCompleto={(pin) => entrar(elegido.id, pin)} />
          </div>
        ) : (
          <div className="pb-8">
            <h1 className="mb-3 text-xl">¿Quién eres?</h1>
            <ul className="grid gap-2 sm:grid-cols-2">
              {usuarios.filter((u) => u.activo).map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => setId(u.id)} className="min-h-20 w-full rounded-2xl bg-suave px-4 py-3 text-left transition hover:bg-linea active:scale-[.98]">
                    <span className="flex items-baseline justify-between gap-2"><span className="text-lg font-bold">{u.nombre}</span><span className="cifra text-tinta2">{u.id}</span></span>
                    <span className="text-sm text-tinta2">{perfiles.find((p) => p.id === u.perfilId)?.nombre}{turno(u.id) && ' · en turno'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {config.modoPruebas && <p className="border-t-2 border-dashed border-linea py-4 text-center text-sm text-tinta2">Datos de prueba: todos los PIN son <strong className="cifra text-tinta">{PIN_PRUEBA}</strong></p>}
      </div>
    </main>
  )
}

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { adminInicial, aprobarEquipo, crearEnServidor, restaurarRespaldo, revisarPuerta, usarEsteServidor, usePuerta } from '../../nube/local'
import type { IdPlantilla } from '../../domain/plantillas'
import { plural } from '../../lib/formato'
import { useStore } from '../../store'
import { useTema } from '../../ui/hooks'
import { Boton, Campo } from '../../ui/kit'
import { ElegirPlantilla } from '../admin/Plantillas'

/** Lo primero que ve un equipo que el servidor del local no conoce. No muestra nada del local. */
export function Puerta() {
  useTema()
  const { estado, anulado, primero, otroPractica } = usePuerta()
  const esperando = estado === 'sin_servidor' || (estado === 'otro' && otroPractica)
  const pendientes = useStore((s) => s.sinc.cola.length)
  useEffect(() => {
    if (!esperando) return
    const t = setInterval(() => void revisarPuerta(), 3000)
    return () => clearInterval(t)
  }, [esperando])
  return (
    <main className="grid min-h-[calc(100dvh-var(--aviso))] place-items-center p-4">
      <div className="ticket w-full max-w-md rounded-t-3xl bg-panel px-5 pt-7 pb-8 sm:px-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="./icono.svg" alt="" className="size-12" />
          <p className="text-2xl leading-none font-extrabold [font-stretch:120%]">Comanda</p>
        </div>
        {estado === 'revisando' && <p className="text-tinta2">Buscando el servidor del local…</p>}
        {estado === 'sin_servidor' && (
          <>
            <h1 className="mb-2 text-xl">No se encuentra el servidor</h1>
            <p className="mb-5 text-tinta2">Revisa que el PC del local esté encendido y que este equipo use el wifi del local. Se sigue intentando solo.</p>
            <Boton className="w-full" onClick={() => void revisarPuerta()}>Intentar ahora</Boton>
          </>
        )}
        {estado === 'sin_permiso' && (primero ? <Primero /> : <Codigo anulado={anulado} />)}
        {estado === 'crear' && <Crear />}
        {estado === 'otro' && otroPractica && (
          <>
            <h1 className="mb-2 text-xl">El local está en modo práctica</h1>
            <p className="text-tinta2">Este equipo guarda {plural(pendientes, 'cambio de verdad', 'cambios de verdad')} sin enviar. Están a salvo: se envían solos cuando un administrador termine la práctica.</p>
          </>
        )}
        {estado === 'otro' && !otroPractica && (
          <>
            <h1 className="mb-2 text-xl">El servidor tiene otros datos</h1>
            <p className="mb-5 text-tinta2">
              {`Este equipo guarda ${plural(pendientes, 'cambio', 'cambios')} de antes que no se pueden enviar a este servidor. Si continúas, se pierden.`}
            </p>
            <Boton variante="peligro" className="w-full" onClick={() => void usarEsteServidor()}>Descartarlos y continuar</Boton>
          </>
        )}
      </div>
    </main>
  )
}

function Formulario({ accion, enviar, children }: { accion: string; enviar: () => Promise<string | undefined | void>; children: ReactNode }) {
  const [error, setError] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const alEnviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError(undefined)
    const x = await enviar()
    setOcupado(false)
    if (x) setError(x)
  }
  return (
    <form className="space-y-4" onSubmit={(e) => void alEnviar(e)}>
      {children}
      <p role="alert" className="font-semibold text-peligro empty:hidden">{error}</p>
      <Boton type="submit" className="w-full" disabled={ocupado}>{ocupado ? 'Un momento…' : accion}</Boton>
    </form>
  )
}

function Primero() {
  const [nombre, setNombre] = useState('PC de caja')
  return (
    <>
      <h1 className="mb-2 text-xl">Comanda quedó instalada</h1>
      <p className="mb-5 text-tinta2">Este PC será el servidor del local. Ponle un nombre para reconocerlo; los demás equipos se autorizan después.</p>
      <Formulario accion="Continuar" enviar={() => aprobarEquipo('', nombre)}>
        <Campo etiqueta="Nombre de este equipo" value={nombre} required maxLength={40} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
      </Formulario>
    </>
  )
}

function Recuperar({ volver }: { volver: () => void }) {
  const [archivo, setArchivo] = useState<File>()
  const [clave, setClave] = useState('')
  return (
    <>
      <h1 className="mb-2 text-xl">Recuperar un respaldo</h1>
      <p className="mb-5 text-tinta2">Vuelven las ventas, la carta, las personas y sus PIN. Los demás equipos se autorizan de nuevo.</p>
      <Formulario accion="Recuperar" enviar={async () => (archivo ? restaurarRespaldo(archivo, clave) : 'Elige el archivo de respaldo.')}>
        <label className="block"><span className="mb-1 block font-semibold">Archivo .respaldo</span><input type="file" accept=".respaldo" className="w-full min-w-0 text-sm" onChange={(e) => setArchivo(e.target.files?.[0])} /></label>
        <Campo etiqueta="Clave de recuperación" value={clave} required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setClave(e.target.value.toUpperCase())} />
      </Formulario>
      <Boton variante="suave" className="mt-3 w-full" onClick={volver}>Volver</Boton>
    </>
  )
}

function Codigo({ anulado }: { anulado?: boolean }) {
  // El código QR trae el código después del «#»: esa parte nunca viaja por la red.
  const [codigo, setCodigo] = useState(() => /^#\/autorizar\/([A-Z0-9-]{8,9})$/.exec(location.hash)?.[1] ?? '')
  useEffect(() => { if (location.hash.startsWith('#/autorizar/')) history.replaceState(null, '', location.pathname) }, [])
  const [nombre, setNombre] = useState('')
  return (
    <>
      <h1 className="mb-2 text-xl">Equipo no autorizado</h1>
      <p className="mb-5 text-tinta2">{anulado ? 'Un administrador le quitó el acceso a este equipo. ' : ''}Pide un código a un administrador: lo crea en Configuración → Servidor y equipos.</p>
      <Formulario accion="Autorizar este equipo" enviar={() => aprobarEquipo(codigo, nombre)}>
        <Campo etiqueta="Código" value={codigo} required maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-2345" onChange={(e) => setCodigo(e.target.value.toUpperCase())} />
        <Campo etiqueta="Nombre de este equipo" value={nombre} required maxLength={40} autoComplete="off" placeholder="Ej. Celular de Diego" onChange={(e) => setNombre(e.target.value)} />
      </Formulario>
    </>
  )
}

function Crear() {
  const [f, setF] = useState(() => ({ nombre: adminInicial().nombre, pin: '', repetido: '' }))
  const [plantilla, setPlantilla] = useState<IdPlantilla>('ejemplo')
  const [recuperar, setRecuperar] = useState(false)
  const solo6 = (v: string) => v.replace(/\D/g, '')
  if (recuperar) return <Recuperar volver={() => setRecuperar(false)} />
  return (
    <>
      <h1 className="mb-2 text-xl">Crear el local</h1>
      <p className="mb-5 text-tinta2">Es la primera vez. Tú quedas como administrador.</p>
      <Formulario
        accion="Crear local"
        enviar={async () => (!f.nombre.trim() ? 'Escribe tu nombre.' : f.pin.length !== 6 ? 'El PIN debe tener exactamente 6 dígitos.' : f.pin !== f.repetido ? 'Los dos PIN no coinciden.' : crearEnServidor(f.nombre, f.pin, plantilla))}
      >
        <Campo etiqueta="Tu nombre" value={f.nombre} maxLength={60} autoComplete="off" onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        <Campo etiqueta="Tu PIN de 6 dígitos" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: solo6(e.target.value) })} />
        <Campo etiqueta="Repite el PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.repetido} onChange={(e) => setF({ ...f, repetido: solo6(e.target.value) })} />
        <ElegirPlantilla titulo="¿Con qué carta partes?" valor={plantilla} onCambio={setPlantilla} />
        <p className="text-sm text-tinta2">¿Tienes tu carta en Excel? Elige «Local vacío» y cárgala después en Configuración → Cargar carta y datos.</p>
      </Formulario>
      <Boton variante="suave" className="mt-3 w-full" onClick={() => setRecuperar(true)}>Tengo un respaldo</Boton>
    </>
  )
}

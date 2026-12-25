import { MonitorSmartphone, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { encode } from 'uqr'
import { fechaHora } from '../../lib/formato'
import { llamar, SIN_RED } from '../../nube/cliente'
import { usePuerta } from '../../nube/local'
import { SIN_SERVIDOR } from '../../nube/modo'
import { leerToken } from '../../store/almacen'
import { confirmar, resultado } from '../../ui/avisos'
import { Boton, Modal, Panel } from '../../ui/kit'

interface Equipo { id: string; nombre: string; creado: number; visto: number; este: boolean }
export const pedirServidor = async <T extends object>(f: string, datos: object = {}): Promise<T | string> => {
  const r = await llamar<T>(f, { p_token: leerToken() ?? '', ...datos })
  return r === SIN_RED ? SIN_SERVIDOR : 'error' in r ? (r.error as string) : (r as T)
}

/** Qué equipos pueden entrar al servidor del local. */
export function Servidor() {
  const [equipos, setEquipos] = useState<Equipo[]>()
  const [error, setError] = useState<string>()
  const [codigo, setCodigo] = useState<{ codigo: string; vence: number }>()
  const cargar = useCallback(async () => {
    const r = await pedirServidor<{ equipos: Equipo[] }>('equipos_listar')
    if (typeof r === 'string') setError(r)
    else { setError(undefined); setEquipos(r.equipos) }
  }, [])
  useEffect(() => { void cargar() }, [cargar])
  const crear = async () => {
    const r = await pedirServidor<{ codigo: string; vence: number }>('equipos_codigo')
    if (typeof r === 'string') resultado(r)
    else setCodigo(r)
  }
  const anular = async (e: Equipo) => {
    if (!(await confirmar({ titulo: `¿Quitar el acceso a ${e.nombre}?`, detalle: 'Deja de conectarse de inmediato y se borran los datos que guarda. Lo que tenga sin enviar se pierde.', accion: 'Quitar acceso', peligro: true }))) return
    const r = await pedirServidor('equipos_anular', { p_id: e.id })
    resultado(typeof r === 'string' ? r : undefined, 'Acceso quitado')
    void cargar()
  }
  return (
    <Panel titulo="Equipos autorizados" bajada="Solo estos equipos pueden entrar, aunque otras personas usen el mismo wifi.">
      <p role="alert" className="mb-2 font-semibold text-peligro empty:hidden">{error}</p>
      <ul className="mb-3 divide-y divide-linea">
        {equipos?.map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-3">
            <MonitorSmartphone size={22} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <strong className="block break-words">{e.nombre}</strong>
              <span className="block text-sm text-tinta2">{e.este ? 'Este equipo' : `Visto: ${fechaHora(new Date(e.visto).toISOString())}`}</span>
            </div>
            {!e.este && <Boton variante="peligro" tam="sm" aria-label={`Quitar acceso a ${e.nombre}`} onClick={() => void anular(e)}>Quitar</Boton>}
          </li>
        ))}
      </ul>
      <Boton className="w-full" onClick={() => void crear()}><Plus size={20} /> Autorizar otro equipo</Boton>
      {codigo && <Autorizar codigo={codigo.codigo} onCerrar={() => { setCodigo(undefined); void cargar() }} />}
    </Panel>
  )
}

function Qr({ texto, nombre }: { texto: string; nombre: string }) {
  const { data, size } = encode(texto, { border: 2, ecc: 'M' })
  const d = data.flatMap((fila, y) => fila.map((v, x) => (v ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={nombre} shapeRendering="crispEdges" className="mx-auto my-3 w-48 rounded-xl bg-white"><path d={d} fill="#000" /></svg>
}

function Autorizar({ codigo, onCerrar }: { codigo: string; onCerrar: () => void }) {
  const { direcciones, huella } = usePuerta()
  const [paso, setPaso] = useState<1 | 2>(1)
  const [n, setN] = useState(0)
  const d = direcciones[n]
  const visible = `${codigo.slice(0, 4)}-${codigo.slice(4)}`
  if (!d) return <Modal titulo="Autorizar otro equipo" ancho="max-w-md" onCerrar={onCerrar}><p>Este PC no está conectado a la red del local, o Comanda se abrió solo para este PC. Revisa el cable de red y vuelve a intentarlo.</p></Modal>
  return (
    <Modal
      titulo={paso === 1 ? 'Paso 1 de 2: certificado' : 'Paso 2 de 2: autorizar'} ancho="max-w-md" onCerrar={onCerrar}
      bajada={paso === 1 ? 'Conecta el otro equipo al wifi del local y escanea este código con su cámara.' : 'Con el certificado ya instalado, escanea este otro código.'}
      pie={paso === 1
        ? <Boton className="w-full" onClick={() => setPaso(2)}>El certificado ya está instalado</Boton>
        : <div className="grid grid-cols-2 gap-2"><Boton variante="borde" onClick={() => setPaso(1)}>Volver</Boton><Boton onClick={onCerrar}>Terminar</Boton></div>}
    >
      {paso === 1 ? (
        <>
          <Qr texto={d.instalar} nombre="Código QR para descargar el certificado" />
          <p className="text-center">o abre <strong className="break-all">{d.instalar}</strong></p>
          <p className="mt-3 text-sm text-tinta2">La página explica cómo instalarlo y funciona 10 minutos. Si ese equipo ya lo tiene, pasa al siguiente paso.</p>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold">Huella del certificado</summary>
            <p className="mt-1 text-tinta2">Debe ser igual a la que muestra el otro equipo.</p>
            <p className="cifra mt-1 break-all">{huella}</p>
          </details>
          {direcciones.length > 1 && (
            <Boton variante="suave" tam="sm" className="mt-3 w-full" onClick={() => setN((n + 1) % direcciones.length)}>¿No abre? Probar otra dirección</Boton>
          )}
        </>
      ) : (
        <>
          <Qr texto={`${d.app}/#/autorizar/${visible}`} nombre="Código QR para autorizar el equipo" />
          <p className="text-center">o abre <strong className="break-all">{d.app}</strong> y escribe:</p>
          <strong className="cifra mt-2 block rounded-2xl bg-suave py-3 text-center text-3xl tracking-widest">{visible}</strong>
          <p className="mt-3 text-sm text-tinta2">Sirve para un solo equipo y vence en 10 minutos. No lo compartas con nadie más.</p>
        </>
      )}
    </Modal>
  )
}

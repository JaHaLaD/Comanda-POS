import { Cloud, CloudCog } from 'lucide-react'
import { useState } from 'react'
import { conectar, crearLocal, desvincular, terminarVinculo } from '../../nube/equipo'
import { useUsuario } from '../../store'
import { vinculado } from '../../store/almacen'
import { avisar, confirmar } from '../../ui/avisos'
import { Boton, Campo, Modal, Panel } from '../../ui/kit'

export function Nube() {
  const [abierto, setAbierto] = useState(false)
  if (vinculado())
    return (
      <Panel titulo="Nube" bajada="Las personas, sus permisos y sus PIN se validan en el servidor.">
        <p className="mb-3 flex items-center gap-2 font-bold text-libre-tx"><Cloud size={20} /> Este equipo está vinculado</p>
        <p className="mb-3 text-sm text-tinta2">Mesas, pedidos, carta y caja todavía se guardan solo en este equipo.</p>
        <Boton
          variante="peligro" className="w-full"
          onClick={async () => { if (await confirmar({ titulo: '¿Desvincular este equipo?', detalle: 'Volverán las personas y los PIN que tenía antes de vincularlo. Tus ventas no se tocan.', accion: 'Desvincular', peligro: true })) await desvincular() }}
        >
          Desvincular este equipo
        </Boton>
      </Panel>
    )
  return (
    <Panel titulo="Nube" bajada="Al vincular este equipo, el servidor valida los PIN y guarda a las personas y sus permisos.">
      <Boton className="w-full" onClick={() => setAbierto(true)}><CloudCog size={20} /> Vincular este equipo</Boton>
      {abierto && <Vincular onCerrar={() => setAbierto(false)} />}
    </Panel>
  )
}

function Vincular({ onCerrar }: { onCerrar: () => void }) {
  const usuario = useUsuario()!
  const [paso, setPaso] = useState<'cuenta' | 'pin'>('cuenta')
  const [f, setF] = useState({ correo: '', clave: '', pin: '', repetido: '' })
  const [error, setError] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const solo6 = (v: string) => v.replace(/\D/g, '')

  const seguir = async (): Promise<string | undefined> => {
    if (paso === 'cuenta') {
      if (!f.correo.trim() || !f.clave) return 'Escribe el correo y la contraseña.'
      const r = await conectar(f.correo, f.clave)
      if ('error' in r) return r.error
      if (r.nuevo) return void setPaso('pin')
    } else {
      if (f.pin.length !== 6) return 'El PIN debe tener exactamente 6 dígitos.'
      if (f.pin !== f.repetido) return 'Los dos PIN no coinciden.'
      const e = await crearLocal(usuario.id, f.pin)
      if (e) return e
    }
    const e = await terminarVinculo()
    if (!e) avisar('Equipo vinculado. Entra con tu PIN.')
    return e
  }
  const enviar = async () => {
    setOcupado(true)
    setError(undefined)
    const e = await seguir()
    setOcupado(false)
    setError(e)
  }
  return (
    <Modal
      titulo={paso === 'cuenta' ? 'Vincular este equipo' : `Nuevo PIN para ${usuario.nombre}`} onCerrar={onCerrar} ancho="max-w-md"
      bajada={paso === 'cuenta' ? 'Usa la cuenta para los equipos que creaste en Supabase.' : 'Es la primera vez que se conecta el local. Este será tu PIN de administrador; no uses 123456.'}
      pie={<Boton type="submit" form="vincular" className="w-full" disabled={ocupado}>{ocupado ? 'Conectando…' : paso === 'cuenta' ? 'Conectar' : 'Crear local en la nube'}</Boton>}
    >
      <form id="vincular" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
        {paso === 'cuenta' ? (
          <>
            <Campo key="correo" etiqueta="Correo" type="email" autoComplete="username" value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} />
            <Campo key="clave" etiqueta="Contraseña" type="password" autoComplete="current-password" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} />
          </>
        ) : (
          <>
            <Campo key="pin" etiqueta="PIN nuevo" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: solo6(e.target.value) })} />
            <Campo key="repetido" etiqueta="Repite el PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.repetido} onChange={(e) => setF({ ...f, repetido: solo6(e.target.value) })} />
            <p className="text-sm text-tinta2">El resto del equipo queda sin PIN. Después asígnalos en Equipo, tocando a cada persona.</p>
          </>
        )}
        <p role="alert" className="min-h-6 font-semibold text-peligro">{error}</p>
      </form>
    </Modal>
  )
}

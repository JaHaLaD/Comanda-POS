import { Cloud, CloudCog, CloudUpload, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { conectar, crearLocal, desvincular, terminarVinculo } from '../../nube/equipo'
import { useEstadoNube } from '../../layout/EstadoNube'
import { fechaHora, plural } from '../../lib/formato'
import { activarSinc, hayDatosEnLaNube, sincronizarAhora } from '../../nube/sincronizar'
import { LOCAL } from '../../nube/modo'
import { Servidor } from './Servidor'
import { nombreUsuario, useStore, useUsuario } from '../../store'
import { vinculado } from '../../store/almacen'
import { avisar, confirmar } from '../../ui/avisos'
import { Boton, Campo, Interruptor, Modal, Panel } from '../../ui/kit'

export function Nube() {
  const [abierto, setAbierto] = useState(false)
  const activa = useStore((s) => s.sinc.activa)
  const pendientes = useStore((s) => s.sinc.cola.length)
  if (LOCAL) return <div className="space-y-4"><Compartidos /><Servidor /></div>
  if (vinculado())
    return (
      <div className="space-y-4">
      {activa ? <Compartidos /> : <Activar />}
      <Panel titulo="Nube" bajada="Las personas, sus permisos y sus PIN se validan en el servidor.">
        <p className="mb-3 flex items-center gap-2 font-bold text-libre-tx"><Cloud size={20} /> Este equipo está vinculado</p>
        <Boton
          variante="peligro" className="w-full"
          onClick={async () => { if (await confirmar({ titulo: '¿Desvincular este equipo?', detalle: `Volverán las personas y los PIN que tenía antes de vincularlo. Las ventas siguen en este equipo${activa ? ', pero dejan de compartirse' : ''}.${pendientes ? ` Hay ${plural(pendientes, 'cambio', 'cambios')} sin enviar que los demás no verán.` : ''}`, accion: 'Desvincular', peligro: true })) await desvincular() }}
        >
          Desvincular este equipo
        </Boton>
      </Panel>
      </div>
    )
  return (
    <Panel titulo="Nube" bajada="Al vincular este equipo, el servidor valida los PIN y guarda a las personas y sus permisos.">
      <Boton className="w-full" onClick={() => setAbierto(true)}><CloudCog size={20} /> Vincular este equipo</Boton>
      {abierto && <Vincular onCerrar={() => setAbierto(false)} />}
    </Panel>
  )
}

/** Primera vez: decide si la nube parte con lo de este equipo o si este equipo toma lo de la nube. */
function Activar() {
  const [hay, setHay] = useState<boolean | null>(null)
  const [error, setError] = useState<string>()
  const [ocupado, setOcupado] = useState(false)
  const revisar = async () => {
    setOcupado(true)
    setError(undefined)
    const r = await hayDatosEnLaNube()
    setOcupado(false)
    if (typeof r === 'object') setError(r.error)
    else setHay(r)
  }
  const activar = async (modo: Parameters<typeof activarSinc>[0]) => {
    setOcupado(true)
    const e = await activarSinc(modo)
    setOcupado(false)
    if (e) { setHay(null); setError(e) } else avisar('Listo: este equipo comparte sus datos')
  }
  return (
    <Panel titulo="Datos compartidos" bajada="Mesas, pedidos, carta y caja todavía se guardan solo en este equipo.">
      <Boton className="w-full" disabled={ocupado} onClick={revisar}><CloudUpload size={20} /> {ocupado ? 'Revisando…' : 'Compartir con los demás'}</Boton>
      <p role="alert" className="mt-2 font-semibold text-peligro empty:hidden">{error}</p>
      {hay === false && (
        <Modal titulo="Subir los datos de este equipo" onCerrar={() => setHay(null)} ancho="max-w-md" bajada="La nube está vacía. Los demás equipos usarán lo que subas desde aquí.">
          <div className="space-y-3">
            <Boton className="w-full" disabled={ocupado} onClick={() => activar('subir_sin_ventas')}>Empezar sin ventas</Boton>
            <p className="text-sm text-tinta2">Sube carta, mesas, inventario y configuración. Borra de este equipo las cuentas, comandas, cajas, reservas y autorizaciones de prueba.</p>
            <Boton variante="borde" className="w-full" disabled={ocupado} onClick={() => activar('subir')}>Subir todo, con las ventas</Boton>
            <p className="text-sm text-tinta2">Elige esta si lo que hay aquí son ventas reales.</p>
          </div>
        </Modal>
      )}
      {hay && (
        <Modal titulo="Usar los datos de la nube" onCerrar={() => setHay(null)} ancho="max-w-md" bajada="Tu local ya tiene datos en la nube.">
          <p className="mb-4">Las mesas, ventas y carta que hay ahora en este equipo se reemplazan por las de la nube. Si las necesitas, descarga antes un respaldo en Pruebas y respaldo.</p>
          <Boton className="w-full" disabled={ocupado} onClick={() => activar('bajar')}>Reemplazar y compartir</Boton>
        </Modal>
      )}
    </Panel>
  )
}

function Compartidos() {
  const s = useStore()
  const { soloLocal, cola, rechazos, ultima } = s.sinc
  const estado = useEstadoNube()!
  const [ocupado, setOcupado] = useState(false)
  const cambiar = async (v: boolean) => {
    if (v && !(await confirmar({
      titulo: '¿Trabajar 100% local?', accion: 'Trabajar 100% local',
      detalle: 'Este equipo deja de enviar y recibir mesas, pedidos y caja: los demás no verán lo que hagas aquí. Al apagarlo, se envía todo en orden.',
    }))) return
    s.sincSoloLocal(v)
  }
  return (
    <>
      <Panel titulo="Datos compartidos" bajada={estado.detalle}>
        <p className={`flex items-center gap-2 font-bold ${estado.atencion ? 'text-peligro' : 'text-libre-tx'}`}><estado.Icono size={20} /> {estado.texto}</p>
        <p className="mb-2 text-sm text-tinta2">{ultima ? `Última conexión: ${fechaHora(new Date(ultima).toISOString())}` : 'Conectando por primera vez…'}</p>
        <Interruptor titulo="Operación 100% Local" detalle="Guarda todo solo en este equipo. Mientras haya conexión, el PIN se sigue validando en el servidor." activo={soloLocal} onCambio={cambiar} />
        {cola.length > 2000 && <p className="mt-2 font-semibold text-peligro">Hay muchos cambios sin enviar. Conéctate pronto: el espacio de este equipo es limitado.</p>}
        {!soloLocal && (
          <Boton variante="borde" className="mt-3 w-full" disabled={ocupado} onClick={async () => { setOcupado(true); await sincronizarAhora(); setOcupado(false) }}>
            <RefreshCw size={18} /> {ocupado ? 'Sincronizando…' : 'Sincronizar ahora'}
          </Boton>
        )}
      </Panel>
      {rechazos.length > 0 && (
        <Panel titulo="Cambios que no se aplicaron" bajada="Chocaron con lo que hizo otra persona. Revísalos y vuelve a ingresarlos si hace falta.">
          <ul className="divide-y divide-linea">
            {rechazos.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <strong className="block break-words">{r.que}</strong>
                  <span className="block text-sm">{r.motivo}</span>
                  <span className="block text-sm text-tinta2">{fechaHora(r.fecha)} · {nombreUsuario(s, r.usuarioId)}</span>
                </div>
                <Boton variante="suave" tam="sm" onClick={() => s.sincOlvidarRechazo(r.id)}>Ya lo revisé</Boton>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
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

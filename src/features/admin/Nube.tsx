import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useEstadoNube } from '../../layout/EstadoNube'
import { fechaHora } from '../../lib/formato'
import { sincronizarAhora } from '../../nube/sincronizar'
import { nombreUsuario, useStore } from '../../store'
import { confirmar } from '../../ui/avisos'
import { Boton, Interruptor, Panel } from '../../ui/kit'
import { Servidor } from './Servidor'

/** Conexión de este equipo con el PC del local, y quiénes más pueden entrar. */
export const Nube = () => <div className="space-y-4"><Compartidos /><Servidor /></div>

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

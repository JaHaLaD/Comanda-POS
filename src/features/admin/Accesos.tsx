import { useCallback, useEffect, useState } from 'react'
import { fechaHora } from '../../lib/formato'
import { usePuerta } from '../../nube/local'
import { nombreUsuario, useStore } from '../../store'
import { Boton, Interruptor, Panel, Vacio } from '../../ui/kit'
import { pedirServidor } from './Servidor'

interface Evento { id: number; fecha: number; tipo: string; equipo: string | null; usuario_id: string | null; detalle: string; alerta: number }
const NOMBRES: Record<string, string> = {
  local_creado: 'Se creó el local', codigo_creado: 'Se creó un código para autorizar', codigo_rechazado: 'Código equivocado o vencido',
  equipo_aprobado: 'Equipo autorizado', equipo_anulado: 'Se quitó el acceso al equipo', equipo_anulado_intento: 'Un equipo sin acceso intentó entrar',
  ingreso: 'Entró con su PIN', pin_rechazado: 'PIN incorrecto', pin_bloqueado: 'PIN bloqueado por muchos intentos', persona_guardada: 'Cambió los datos de una persona', persona_quitada: 'Quitó a una persona', cliente_borrado: 'Borró los datos de un cliente',
  perfil_guardado: 'Cambió un perfil', clave_vista: 'Vio la clave de recuperación', respaldo_descargado: 'Descargó un respaldo', respaldo_restaurado: 'Se recuperó un respaldo', datos_traspasados: 'Trajo datos de la versión anterior', practica_iniciada: 'Encendió el modo práctica', practica_terminada: 'Terminó el modo práctica', empezo_de_cero: 'Borró las ventas para empezar de cero', cambio_rechazado: 'Cambio no permitido',
}

/** Quién entró, desde qué equipo, y lo que el servidor rechazó. */
export function Accesos() {
  const s = useStore()
  const alertas = usePuerta((p) => p.alertas)
  const [solo, setSolo] = useState(alertas > 0)
  const [r, setR] = useState<{ visto: number; registro: Evento[] }>()
  const [error, setError] = useState<string>()
  const cargar = useCallback(async () => {
    const x = await pedirServidor<{ visto: number; registro: Evento[] }>('registro_listar', { p_solo_alertas: solo })
    if (typeof x === 'string') setError(x)
    else { setError(undefined); setR(x) }
  }, [solo])
  useEffect(() => { void cargar() }, [cargar])
  const marcar = async () => {
    const x = await pedirServidor('registro_visto', { p_id: r!.registro[0].id })
    if (typeof x === 'string') return setError(x)
    usePuerta.setState({ alertas: 0 })
    void cargar()
  }
  const nuevo = (e: Evento) => !!e.alerta && e.id > r!.visto
  const persona = (e: Evento) => (['persona_guardada', 'persona_quitada'].includes(e.tipo) ? `${nombreUsuario(s, e.usuario_id ?? '')} → ${nombreUsuario(s, e.detalle)}` : e.usuario_id && nombreUsuario(s, e.usuario_id))
  const detalle = (e: Evento) => (e.tipo === 'codigo_rechazado' ? `Decía llamarse «${e.detalle}»` : e.tipo === 'cambio_rechazado' ? e.detalle : undefined)
  return (
    <Panel titulo="Registro de accesos" bajada="Quién entró, desde qué equipo, y los intentos que el servidor rechazó.">
      <p role="alert" className="mb-2 font-semibold text-peligro empty:hidden">{error}</p>
      <Interruptor titulo="Ver solo lo sospechoso" detalle="Códigos equivocados, PIN bloqueados y cambios no permitidos." activo={solo} onCambio={setSolo} />
      {r?.registro.some(nuevo) && <Boton className="mt-3 w-full" onClick={() => void marcar()}>Marcar todo como revisado</Boton>}
      {r && (r.registro.length ? (
        <ul className="mt-2 divide-y divide-linea">
          {r.registro.map((e) => (
            <li key={e.id} className="py-3">
              <strong className={`block ${e.alerta ? 'text-peligro' : ''}`}>{NOMBRES[e.tipo] ?? e.tipo}{nuevo(e) && ' · por revisar'}</strong>
              {detalle(e) && <span className="block break-words">{detalle(e)}</span>}
              <span className="block text-sm break-words text-tinta2">{[fechaHora(new Date(e.fecha).toISOString()), persona(e), e.equipo].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      ) : <Vacio>{solo ? 'No hay nada sospechoso.' : 'Aún no hay registros.'}</Vacio>)}
    </Panel>
  )
}

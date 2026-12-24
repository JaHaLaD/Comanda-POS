import { UserMinus, UserPlus, UserRoundCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PERMISOS, permisosDe } from '../../domain/permisos'
import type { Perfil, Permiso, Usuario } from '../../domain/types'
import { guardarPerfil, guardarPersona, refrescarEquipo } from '../../nube/equipo'
import { plural } from '../../lib/formato'
import { useStore } from '../../store'
import { confirmar, resultado } from '../../ui/avisos'
import { Boton, Campo, Interruptor, Lista, Modal, Pagina, Panel } from '../../ui/kit'

export function Equipo() {
  const s = useStore()
  useEffect(() => { void refrescarEquipo() }, [])
  const [usuario, setUsuario] = useState<Usuario | 'nuevo' | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const quitadas = s.usuarios.filter((u) => !u.activo)
  return (
    <Pagina titulo="Equipo" bajada="Cada persona tiene un ID y un PIN de 6 dígitos. Los permisos vienen de su perfil y se pueden ajustar uno a uno." accion={<Boton onClick={() => setUsuario('nuevo')}><UserPlus size={20} /> Agregar persona</Boton>}>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Panel titulo="Personas">
          <ul className="divide-y divide-linea">{s.usuarios.filter((u) => u.activo).map((u) => <Persona key={u.id} u={u} onAbrir={() => setUsuario(u)} />)}</ul>
          {quitadas.length > 0 && (
            <details className="mt-3 border-t border-linea pt-2">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-tinta2">Personas quitadas ({quitadas.length})</summary>
              <ul className="divide-y divide-linea">{quitadas.map((u) => <Persona key={u.id} u={u} onAbrir={() => setUsuario(u)} />)}</ul>
            </details>
          )}
        </Panel>
        <Panel titulo="Perfiles" bajada="Al cambiar un perfil cambian todas las personas que lo usan.">
          <ul className="divide-y divide-linea">
            {s.perfiles.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setPerfil(p)} className="flex min-h-16 w-full items-center justify-between gap-3 text-left">
                  <strong>{p.nombre}</strong><span className="cifra text-sm text-tinta2">{plural(p.permisos.length, 'permiso', 'permisos')}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {usuario && <FichaUsuario usuario={usuario === 'nuevo' ? undefined : usuario} onCerrar={() => setUsuario(null)} />}
      {perfil && <FichaPerfil inicial={perfil} onCerrar={() => setPerfil(null)} />}
    </Pagina>
  )
}

function Persona({ u, onAbrir }: { u: Usuario; onAbrir: () => void }) {
  const s = useStore()
  return (
    <li>
      <button type="button" onClick={onAbrir} className="flex min-h-16 w-full items-center gap-3 text-left">
        <span className="cifra w-10 text-lg font-extrabold">{u.id}</span>
        <span className="min-w-0 flex-1"><strong className="block break-words">{u.nombre}</strong><span className="text-sm text-tinta2">{s.perfiles.find((p) => p.id === u.perfilId)?.nombre}{u.permisosPropios && ' · permisos propios'}{u.activo && u.sinPin && <strong className="text-peligro"> · falta su PIN</strong>}</span></span>
        {u.activo && s.turnos.some((t) => t.usuarioId === u.id && !t.fin) && <span className="text-sm font-semibold text-libre-tx">En turno</span>}
      </button>
    </li>
  )
}

function EditorPermisos({ valor, onCambio }: { valor: Permiso[]; onCambio: (p: Permiso[]) => void }) {
  return (
    <>
      {[...new Set(PERMISOS.map((p) => p.grupo))].map((g) => (
        <fieldset key={g} className="mt-4">
          <legend className="font-bold">{g}</legend>
          {PERMISOS.filter((p) => p.grupo === g).map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5 accent-(--accion)" checked={valor.includes(p.id)} onChange={(e) => onCambio(e.target.checked ? [...valor, p.id] : valor.filter((x) => x !== p.id))} /> {p.nombre}
            </label>
          ))}
        </fieldset>
      ))}
    </>
  )
}

function FichaUsuario({ usuario, onCerrar }: { usuario?: Usuario; onCerrar: () => void }) {
  const { perfiles, usuarioId } = useStore()
  const [ocupado, setOcupado] = useState(false)
  const guardar = async (datos: Parameters<typeof guardarPersona>[0], exito: string) => {
    setOcupado(true)
    const e = await guardarPersona(datos)
    setOcupado(false)
    if (resultado(e, exito)) onCerrar()
  }
  /** Usa la ficha guardada: quitar a alguien no aplica cambios a medio escribir. */
  const cambiarActivo = async (activo: boolean) => {
    if (!usuario) return
    if (!activo && !(await confirmar({
      titulo: `¿Quitar a ${usuario.nombre}?`, accion: 'Quitar del equipo', peligro: true,
      detalle: 'Ya no podrá entrar ni aprobar. Sus ventas y autorizaciones se conservan, y sus mesas abiertas siguen abiertas. Puedes reincorporarla después.',
    }))) return
    const { id, nombre, perfilId, permisosPropios } = usuario
    await guardar({ id, nombre, perfilId, permisosPropios, activo }, activo ? `${nombre} volvió al equipo` : `${nombre} ya no está en el equipo`)
  }
  const [u, setU] = useState({ nombre: usuario?.nombre ?? '', perfilId: usuario?.perfilId ?? 'garzon', activo: usuario?.activo ?? true, permisosPropios: usuario?.permisosPropios, pin: '' })
  const dePerfil = perfiles.find((p) => p.id === u.perfilId)?.permisos ?? []
  return (
    <Modal titulo={usuario ? `${usuario.nombre} ${usuario.id}` : 'Agregar persona'} bajada={usuario ? undefined : 'Recibirá el siguiente ID disponible.'} onCerrar={onCerrar} pie={<Boton className="w-full" disabled={ocupado} onClick={() => guardar({ ...u, id: usuario?.id, pin: u.pin || undefined }, 'Persona guardada')}>{ocupado ? 'Guardando…' : 'Guardar persona'}</Boton>}>
      <div className="space-y-4">
        <Campo etiqueta="Nombre" value={u.nombre} onChange={(e) => setU({ ...u, nombre: e.target.value })} />
        <Lista etiqueta="Perfil" value={u.perfilId} onChange={(e) => setU({ ...u, perfilId: e.target.value })}>{perfiles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Lista>
        <Campo etiqueta={usuario ? 'Nuevo PIN (opcional)' : 'PIN'} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={u.pin} onChange={(e) => setU({ ...u, pin: e.target.value.replace(/\D/g, '') })} ayuda="Exactamente 6 dígitos. No se puede volver a ver, solo reemplazar." />
        <Interruptor titulo="Permisos propios" detalle="Reemplazan los del perfil, solo para esta persona." activo={!!u.permisosPropios} onCambio={(v) => setU({ ...u, permisosPropios: v ? (usuario ? permisosDe(usuario, perfiles) : dePerfil) : undefined })} />
      </div>
      {usuario && (
        <div className="mt-5 border-t border-linea pt-4">
          {usuario.id === usuarioId ? <p className="text-sm text-tinta2">No puedes quitarte a ti. Debe hacerlo otra persona que gestione el equipo.</p>
            : usuario.activo ? <Boton variante="peligro" className="w-full" disabled={ocupado} onClick={() => cambiarActivo(false)}><UserMinus size={20} /> Quitar del equipo</Boton>
            : <Boton variante="borde" className="w-full" disabled={ocupado} onClick={() => cambiarActivo(true)}><UserRoundCheck size={20} /> Reincorporar al equipo</Boton>}
        </div>
      )}
      {u.permisosPropios && <EditorPermisos valor={u.permisosPropios} onCambio={(permisosPropios) => setU({ ...u, permisosPropios })} />}
    </Modal>
  )
}

function FichaPerfil({ inicial, onCerrar }: { inicial: Perfil; onCerrar: () => void }) {
  const [p, setP] = useState(inicial)
  return (
    <Modal titulo={`Perfil ${inicial.nombre}`} onCerrar={onCerrar} pie={<Boton className="w-full" onClick={async () => { if (resultado(await guardarPerfil(p), 'Perfil guardado')) onCerrar() }}>Guardar perfil</Boton>}>
      <Campo etiqueta="Nombre" value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })} />
      <div className="mt-3"><Interruptor titulo="Vista simple" detalle="Pantalla sin menú lateral ni herramientas técnicas, con botones grandes." activo={p.vistaSimple} onCambio={(vistaSimple) => setP({ ...p, vistaSimple })} /></div>
      <EditorPermisos valor={p.permisos} onCambio={(permisos) => setP({ ...p, permisos })} />
    </Modal>
  )
}

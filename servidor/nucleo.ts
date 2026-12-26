import { createHash, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { backup, DatabaseSync } from 'node:sqlite'
import { avisosPara, type Aviso, type DatosAvisos } from '../src/domain/avisos'
import { aplicarEn, TABLAS, type Cambio, type Fila, type Movimiento } from '../src/domain/movimientos'
import { acumular, type Estadisticas } from '../src/domain/estadisticas'
import { puede } from '../src/domain/permisos'
import { fichaDe, olvidar, olvidarComanda, type FichaCliente } from '../src/domain/reparto'
import { Rechazo, revisar } from './reglas'
import type { Autorizacion, Comanda, Config, Cuenta, Perfil, Permiso, PermisoAutorizacion, Turno, Usuario } from '../src/domain/types'

/**
 * Los datos y las reglas del local. No sabe de red: eso está en http.ts. Todo lo que llega de un equipo se trata como
 * sospechoso, aunque esté aprobado.
 */

type Objeto = Record<string, any>
export type Falla = { error: string; codigo?: string }

const DIA = 86_400_000
const SESION_MS = 16 * 3600_000
const CODIGO_MS = 10 * 60_000
const PAGINA = 1000
const OBVIOS = ['123456', '654321', '012345', '543210', '123123', '112233', '121212']
const SIN_SESION: Falla = { error: 'Tu sesión venció. Bloquea y vuelve a entrar con tu PIN.', codigo: 'sesion' }
const NO_EQUIPO: Falla = { error: 'Tu perfil no puede gestionar el equipo.' }
const SIN_ADMIN = 'Debe quedar al menos una persona activa, con PIN, que pueda configurar y gestionar el equipo.'
/** Sin letras ni números que se confundan al dictarlos. */
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const COMPARTIDAS = new Set<string>(Object.values(TABLAS))
const CON_ORDEN = new Set(['estaciones', 'insumos', 'categorias', 'productos', 'promociones', 'zonas', 'mesas'])

/** Lo que se vende u ocurre en el día a día; el resto es la configuración del local. */
const DE_VENTAS = "('reservas', 'cuentas', 'comandas', 'cajas', 'turnos', 'autorizaciones', 'movimientos_stock', 'compras', 'cierres', 'salidas', 'dias')"

const huella = (x: string) => createHash('sha256').update(x).digest('hex')
const texto = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '')
const iso = () => new Date().toISOString()
const cifrarPin = (pin: string, sal: string) => scryptSync(pin, sal, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
const problemaPin = (pin: unknown) =>
  typeof pin !== 'string' || !/^\d{6}$/.test(pin) ? 'El PIN debe tener exactamente 6 dígitos.'
    : /^(\d)\1{5}$/.test(pin) || OBVIOS.includes(pin) ? 'Ese PIN es muy fácil de adivinar. Elige otro.' : undefined

export interface Equipo { id: string; nombre: string }
export type Local = ReturnType<typeof abrirLocal>

export function abrirLocal(archivo: string) {
  const db = new DatabaseSync(archivo)
  // synchronous=full: cada venta queda en el disco antes de responder, aunque se corte la luz.
  db.exec(`
    pragma journal_mode = wal; pragma synchronous = full; pragma foreign_keys = on; pragma secure_delete = on;
    create table if not exists ajustes (clave text primary key, valor text not null) strict;
    create table if not exists filas (
      t text not null, id text not null, datos text not null, borrado int not null default 0, rev int not null, orden int not null, cambiado int not null,
      primary key (t, id)) strict;
    create index if not exists filas_rev on filas (rev);
    create index if not exists filas_cliente on filas (json_extract(datos, '$.cliente.clave')) where t = 'cuentas';
    create table if not exists pins (usuario_id text primary key, sal text not null, clave blob not null, fallos int not null default 0, hasta int not null default 0) strict;
    create table if not exists equipos (id text primary key, nombre text not null, llave text not null unique, creado int not null, visto int not null, anulado int) strict;
    create table if not exists codigos (codigo text primary key, vence int not null) strict;
    create table if not exists sesiones (token text primary key, usuario_id text not null, equipo_id text not null references equipos (id), vence int not null) strict;
    create table if not exists atiende (equipo_id text primary key, usuario_id text not null) strict;
    create table if not exists conocidos (equipo_id text not null references equipos (id), usuario_id text not null, primary key (equipo_id, usuario_id)) strict;
    create table if not exists movimientos (id text primary key, usuario_id text not null, equipo_id text not null, recibido int not null, con_sesion int not null, rechazo text, cambios text) strict;
    create table if not exists registro (id integer primary key, fecha int not null, tipo text not null, equipo_id text, usuario_id text, detalle text not null default '') strict;
  `)
  let paraAvisos: { rev: number; datos: DatosAvisos } | undefined
  const consultas = new Map<string, ReturnType<typeof db.prepare>>()
  const q = (sql: string) => {
    let s = consultas.get(sql)
    if (!s) consultas.set(sql, (s = db.prepare(sql)))
    return s
  }
  const uno = <T = Objeto>(sql: string, ...v: any[]) => q(sql).get(...v) as T | undefined
  const todos = <T = Objeto>(sql: string, ...v: any[]) => q(sql).all(...v) as T[]
  const hacer = (sql: string, ...v: any[]) => q(sql).run(...v)
  let nivel = 0
  /** Todo o nada. Anidada, deshace solo su parte. */
  const juntos = <T>(f: () => T): T => {
    const punto = `p${nivel}`
    db.exec(nivel ? `savepoint ${punto}` : 'begin immediate')
    nivel++
    try {
      const r = f()
      nivel--
      db.exec(nivel ? `release ${punto}` : 'commit')
      return r
    } catch (e) {
      nivel--
      db.exec(nivel ? `rollback to ${punto}; release ${punto}` : 'rollback')
      throw e
    }
  }

  const ajuste = (clave: string) => uno<{ valor: string }>('select valor from ajustes where clave = ?', clave)?.valor
  const fijar = (clave: string, valor: string) => hacer('insert into ajustes values (?, ?) on conflict (clave) do update set valor = excluded.valor', clave, valor)
  const rev = () => Number(ajuste('rev') ?? 0)
  const siguienteRev = () => { const n = rev() + 1; fijar('rev', String(n)); return n }
  if (!ajuste('local')) fijar('local', randomUUID())

  const anotar = (tipo: string, equipoId: string | null, usuarioId: string | null = null, detalle = '') =>
    hacer('insert into registro (fecha, tipo, equipo_id, usuario_id, detalle) values (?, ?, ?, ?, ?)', Date.now(), tipo, equipoId, usuarioId, detalle)

  const SOSPECHOSOS = "('codigo_rechazado', 'pin_bloqueado', 'equipo_anulado_intento', 'cambio_rechazado')"
  const alertas = () => uno<{ n: number }>(`select count(*) n from registro where tipo in ${SOSPECHOSOS} and id > ?`, Number(ajuste('registro_visto') ?? 0))!.n
  // El registro no puede llenar el disco del PC.
  const podarRegistro = () => hacer('delete from registro where id <= (select max(id) from registro) - 50000')

  // ---------- Filas ----------
  const leer = (t: string, id: string) => {
    const f = uno<{ datos: string; borrado: number }>('select datos, borrado from filas where t = ? and id = ?', t, id)
    return f && { datos: JSON.parse(f.datos) as Objeto, borrado: !!f.borrado }
  }
  const escribir = (t: string, id: string, datos: Objeto, borrado = false) => {
    const n = siguienteRev()
    hacer(`insert into filas values (?, ?, ?, ?, ?, ?, ?)
      on conflict (t, id) do update set datos = excluded.datos, borrado = excluded.borrado, rev = excluded.rev, cambiado = excluded.cambiado`,
    t, id, JSON.stringify(datos), borrado ? 1 : 0, n, n, Date.now())
  }
  const lista = <T>(t: string) => todos<{ datos: string }>('select datos from filas where t = ? and borrado = 0 order by orden', t).map((x) => JSON.parse(x.datos) as T)

  const cuentasDe = (clave: unknown, max: number) =>
    typeof clave !== 'string' || !/^\d{8,9}$/.test(clave) ? [] : todos<{ datos: string }>("select datos from filas where t = 'cuentas' and borrado = 0 and json_extract(datos, '$.cliente.clave') = ? order by orden desc limit ?", clave, max).map((x) => JSON.parse(x.datos) as Cuenta)

  // ---------- Personas y PIN ----------
  const usuario = (id: string) => { const f = leer('usuarios', id); return f && !f.borrado ? (f.datos as Usuario) : undefined }
  const autorizado = (id: string, permiso: Permiso) => puede(usuario(id), lista<Perfil>('perfiles'), permiso)
  const quedaAdmin = () => {
    const perfiles = lista<Perfil>('perfiles')
    return lista<Usuario>('usuarios').some((u) => puede(u, perfiles, 'equipo') && puede(u, perfiles, 'configurar') && !!uno('select 1 from pins where usuario_id = ?', u.id))
  }
  const ponerPin = (id: string, pin: string) => {
    const sal = randomBytes(16).toString('hex')
    hacer(`insert into pins (usuario_id, sal, clave) values (?, ?, ?)
      on conflict (usuario_id) do update set sal = excluded.sal, clave = excluded.clave, fallos = 0, hasta = 0`, id, sal, cifrarPin(pin, sal))
  }
  /** Cada 5 fallos bloquea: 30 s, 1 min, 2 min… hasta 15 min. */
  const probarPin = (id: string, pin: unknown): string | undefined => {
    if (!usuario(id)?.activo) return 'Perfil inactivo.'
    const p = uno<{ sal: string; clave: Uint8Array; fallos: number; hasta: number }>('select sal, clave, fallos, hasta from pins where usuario_id = ?', id)
    if (!p) return 'Aún no tiene PIN. Un administrador debe asignarlo en Equipo.'
    if (p.hasta > Date.now()) return `Demasiados intentos. Espera ${Math.ceil((p.hasta - Date.now()) / 1000)} s.`
    if (typeof pin === 'string' && /^\d{6}$/.test(pin) && timingSafeEqual(cifrarPin(pin, p.sal), p.clave)) {
      if (p.fallos) hacer('update pins set fallos = 0, hasta = 0 where usuario_id = ?', id)
      return
    }
    const fallos = p.fallos + 1
    const quedan = (5 - (fallos % 5)) % 5
    const espera = quedan ? 0 : Math.min(900, 30 * 2 ** Math.min(10, fallos / 5 - 1))
    hacer('update pins set fallos = ?, hasta = ? where usuario_id = ?', fallos, espera ? Date.now() + espera * 1000 : 0, id)
    return espera ? `Demasiados intentos. Espera ${espera} s.` : quedan === 1 ? 'PIN incorrecto. Queda 1 intento.' : `PIN incorrecto. Quedan ${quedan} intentos.`
  }
  /** La sesión vale solo en el equipo donde se escribió el PIN. */
  const quien = (equipo: Equipo, token: unknown): string | undefined => {
    if (typeof token !== 'string' || !token) return
    const s = uno<{ usuario_id: string }>('select usuario_id from sesiones where token = ? and equipo_id = ? and vence > ?', huella(token), equipo.id, Date.now())
    return s && usuario(s.usuario_id)?.activo ? s.usuario_id : undefined
  }
  const anotarPin = (equipo: Equipo, id: string, error: string) => anotar(error.startsWith('Demasiados') ? 'pin_bloqueado' : 'pin_rechazado', equipo.id, usuario(id) ? id : null)
  const conocer = (equipo: Equipo, id: string) => hacer('insert or ignore into conocidos values (?, ?)', equipo.id, id)
  const esConocido = (equipo: Equipo, id: string) => !!uno('select 1 from conocidos where equipo_id = ? and usuario_id = ?', equipo.id, id)
  /** Exige sesión y permiso para gestionar equipos y personas. */
  const comoAdmin = <T extends object>(equipo: Equipo, token: unknown, f: (yo: string) => T): T | Falla => {
    const yo = quien(equipo, token)
    if (!yo) return SIN_SESION
    return autorizado(yo, 'equipo') ? f(yo) : NO_EQUIPO
  }

  // ---------- Movimientos ----------
  function aplicar(equipo: Equipo, m: Movimiento): void {
    const yo = m.usuarioId
    // Quien firma tuvo que escribir su PIN en este equipo alguna vez: un equipo no puede actuar a nombre de otra persona.
    if (!esConocido(equipo, yo)) throw new Rechazo('Quien hizo el cambio nunca ha entrado con su PIN en este equipo.')
    validarForma(m)
    const alCerrar = revisar(m, {
      yo, leer, puede: (...p) => p.some((x) => autorizado(yo, x)),
      editaPlano: () => lista<Autorizacion>('autorizaciones').some((a) => a.permiso === 'aut_editar_plano' && a.solicitaId === yo && a.resultado === 'aprobada' && a.usada && Date.now() - Date.parse(a.fecha) < DIA),
    })
    const conPago = m.cambios.some((c) => c.t === 'cuentas' && c.op === 'alta' && c.ruta?.[0] === 'pagos')
    for (const c of m.cambios) {
      const ruta = c.ruta ?? []
      const campo = typeof ruta[0] === 'string' ? ruta[0] : undefined
      const entera = !ruta.length
      if (c.t === 'autorizaciones' && (c.op === 'baja' || (!entera && campo !== 'usada' && campo !== 'revisadaPor')))
        throw new Rechazo('Una autorización no se puede modificar.')

      const f = leer(c.t, c.id)
      if (entera && c.op === 'alta') {
        if (f) continue
        const v: Objeto = { ...(c.v as Objeto), id: c.id }
        if (c.t === 'autorizaciones') revisarAutorizacion(equipo, v as Autorizacion, yo)
        if (c.t === 'cuentas') v.folio = numeroLibre('cuentas', 'folio', v.folio)
        if (c.t === 'comandas') {
          v.numero = numeroLibre('comandas', 'numero', v.numero)
          const cuenta = leer('cuentas', String(v.cuentaId))
          if (cuenta?.borrado) throw new Rechazo('Esa cuenta se juntó con otra. Vuelve a ingresarlo en la cuenta nueva.')
          // Un pedido que llega tarde a una cuenta ya cerrada la reabre: si no, nadie lo cobraría.
          if (cuenta && ['cerrada', 'anulada'].includes(cuenta.datos.estado)) {
            const { cerradaEn: _, ...d } = cuenta.datos
            escribir('cuentas', String(v.cuentaId), { ...d, estado: 'abierta' })
          }
        }
        escribir(c.t, c.id, v)
        continue
      }
      if (!f) continue
      if (f.borrado) {
        if (c.t === 'cuentas' && c.op !== 'baja') throw new Rechazo('Esa cuenta se juntó con otra. Vuelve a ingresarlo en la cuenta nueva.')
        continue
      }
      if (entera) { escribir(c.t, c.id, f.datos, true); continue }
      if (c.t === 'cuentas') {
        const lineas = f.datos.lineas as { id: string; estado: string }[]
        // Dos personas enviaron o anularon lo mismo: vale la primera. Un pago nunca se descarta por esto.
        if (c.si !== undefined && !conPago && lineas.find((l) => l.id === (ruta[1] as { id: string } | undefined)?.id)?.estado !== c.si)
          throw new Rechazo('Otra persona ya había enviado, anulado o quitado ese producto.')
        if (campo === 'estado') {
          if (['cerrada', 'anulada'].includes(f.datos.estado)) continue
          if (c.n !== undefined && lineas.filter((l) => l.estado !== 'borrador').length !== c.n)
            throw new Rechazo('Llegó otro pedido para esa cuenta: sigue abierta para cobrarlo.')
        }
      }
      // Cocina marcó listo un plato que ya estaba anulado.
      if (c.t === 'comandas' && campo === 'items' && ruta[2] === 'estado'
        && (f.datos.items as { id: string; estado: string }[]).find((i) => i.id === (ruta[1] as { id: string }).id)?.estado === 'anulado') continue
      escribir(c.t, c.id, aplicarEn(f.datos, ruta, c) as Objeto)
    }
    alCerrar()
  }
  /** Las aprobadas por el servidor ya están guardadas: las que llegan por aquí se hicieron sin conexión y quedan por revisar. */
  function revisarAutorizacion(equipo: Equipo, a: Autorizacion, yo: string): void {
    if (a.solicitaId !== yo || a.usada || !['aprobada', 'rechazada'].includes(a.resultado)) throw new Rechazo('Esa aprobación no es válida.')
    if (a.resultado === 'aprobada' && (!esConocido(equipo, a.apruebaId) || !String(a.permiso).startsWith('aut_') || !autorizado(a.apruebaId, a.permiso)))
      throw new Rechazo('Esa aprobación no es válida.')
    delete a.revisadaPor
    a.sinConexion = true
  }
  /** Sin conexión, dos equipos pueden usar el mismo número: el segundo toma el que sigue. */
  function numeroLibre(t: string, campo: string, n: unknown): number {
    const usado = Number.isSafeInteger(n) && !uno(`select 1 from filas where t = ? and json_extract(datos, '$.${campo}') = ?`, t, n as number)
    return usado ? (n as number) : uno<{ n: number }>(`select coalesce(max(json_extract(datos, '$.${campo}')), 0) + 1 n from filas where t = ?`, t)!.n
  }

  const novedades = (cursor: number): { filas: Fila[]; cursor: number; mas: boolean } => {
    const [d8, d31] = [Date.now() - 8 * DIA, Date.now() - 31 * DIA]
    // Lo antiguo ya cerrado queda en el PC y no ocupa espacio en los equipos.
    const fs = todos<{ t: string; id: string; datos: string; borrado: number; rev: number; orden: number }>(`
      select t, id, datos, borrado, rev, orden from filas where rev > ? and (
        t not in ('reservas', 'cuentas', 'comandas', 'cajas', 'turnos', 'autorizaciones', 'movimientos_stock', 'compras', 'cierres', 'salidas')
        or cambiado > case when t in ('reservas', 'cuentas', 'comandas') then ? else ? end
        or (t = 'reservas' and json_extract(datos, '$.estado') = 'pendiente')
        or (t = 'cuentas' and json_extract(datos, '$.estado') in ('abierta', 'pidiendo_cuenta'))
        or (t = 'compras' and (cambiado > ? or (json_extract(datos, '$.incompleta') and json_extract(datos, '$.reclamo') is null)
          or exists (select 1 from json_each(datos, '$.lineas') where json_extract(value, '$.vence') > ?)))
        or (t = 'cajas' and json_extract(datos, '$.cerradaEn') is null)
        or (t = 'salidas' and json_extract(datos, '$.rendidaEn') is null)
        or (t = 'turnos' and json_extract(datos, '$.fin') is null))
      order by rev limit ${PAGINA}`, cursor, d8, d31, Date.now() - 90 * DIA, new Date(d31).toISOString().slice(0, 10))
    const mas = fs.length === PAGINA
    return {
      filas: fs.map((f) => ({
        t: f.t, id: f.id, ...(f.borrado && { borrado: true }), ...(CON_ORDEN.has(f.t) && { orden: f.orden }),
        ...(!f.borrado && COMPARTIDAS.has(f.t) && { datos: JSON.parse(f.datos) as Objeto }),
      })),
      cursor: Math.max(cursor, mas ? fs[fs.length - 1].rev : rev()), mas,
    }
  }

  podarRegistro()
  const api = {
    // ---------- Equipos ----------
    /** ¿Quien tiene la sesión en este equipo puede hacer esto? */
    permite: (equipo: Equipo, token: unknown, ...p: Permiso[]): boolean => { const yo = quien(equipo, token); return !!yo && p.some((x) => autorizado(yo, x)) },
    /** Código para aprobar un equipo. Se guarda solo su huella, sirve una vez y vence. */
    nuevoCodigo(porEquipo: string | null = null, porUsuario: string | null = null): { codigo: string; vence: number } {
      const codigo = Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('')
      const vence = Date.now() + CODIGO_MS
      juntos(() => {
        hacer('delete from codigos where vence < ?', Date.now())
        hacer('insert into codigos values (?, ?)', huella(codigo), vence)
        anotar('codigo_creado', porEquipo, porUsuario)
      })
      return { codigo, vence }
    },
    /** El propio PC, recién instalado, no necesita código: nadie más puede llegar por ahí. */
    aprobarPrimero(nombre: unknown): { llave: string } | Falla {
      return uno('select 1 from equipos') ? { error: 'Este PC ya tiene equipos autorizados: hace falta un código.' } : api.aprobar(api.nuevoCodigo().codigo, nombre)
    },
    sinEquipos: () => !uno('select 1 from equipos'),
    aprobar(codigo: unknown, nombre: unknown): { llave: string } | Falla {
      const n = texto(nombre, 40)
      if (!n) return { error: 'Escribe un nombre para este equipo.' }
      return juntos(() => {
        const limpio = texto(codigo, 40).toUpperCase().replace(/[^A-Z0-9]/g, '')
        if (!hacer('delete from codigos where codigo = ? and vence > ?', huella(limpio), Date.now()).changes) {
          anotar('codigo_rechazado', null, null, n)
          return { error: 'El código no es válido o ya venció. Pide uno nuevo.' }
        }
        const llave = randomBytes(32).toString('base64url')
        const id = randomUUID()
        hacer('insert into equipos values (?, ?, ?, ?, ?, null)', id, n, huella(llave), Date.now(), Date.now())
        anotar('equipo_aprobado', id, null, n)
        return { llave }
      })
    },
    equipoDe(llave: string | undefined): Equipo | 'anulado' | undefined {
      if (!llave) return
      const e = uno<{ id: string; nombre: string; visto: number; anulado: number | null }>('select id, nombre, visto, anulado from equipos where llave = ?', huella(llave))
      if (!e) return
      if (e.anulado) {
        // Uno por hora basta para saber que alguien sigue intentando.
        if (Date.now() - e.visto > 3600_000) { hacer('update equipos set visto = ? where id = ?', Date.now(), e.id); anotar('equipo_anulado_intento', e.id) }
        return 'anulado'
      }
      if (Date.now() - e.visto > 60_000) hacer('update equipos set visto = ? where id = ?', Date.now(), e.id)
      return { id: e.id, nombre: e.nombre }
    },
    hayCodigos: () => !!uno('select 1 from codigos where vence > ?', Date.now()),
    hayEquipos: () => !!uno('select 1 from equipos where anulado is null'),
    estado: () => ({ local: ajuste('local')!, listo: !!uno(`select 1 from filas where t = 'usuarios'`) }),
    rev,
    equipos_listar: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, () => ({
      equipos: todos<{ id: string; nombre: string; creado: number; visto: number }>('select id, nombre, creado, visto from equipos where anulado is null order by creado')
        .map((e) => ({ ...e, este: e.id === equipo.id })),
    })),
    equipos_codigo: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo) => api.nuevoCodigo(equipo.id, yo)),
    equipos_anular: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo): { ok: true } | Falla => {
      if (p.p_id === equipo.id) return { error: 'No puedes anular el equipo que estás usando. Hazlo desde otro.' }
      return juntos(() => {
        if (!hacer('update equipos set anulado = ? where id = ? and anulado is null', Date.now(), texto(p.p_id, 60)).changes) return { error: 'Ese equipo ya no está autorizado.' }
        hacer('delete from sesiones where equipo_id = ?', p.p_id)
        hacer('delete from atiende where equipo_id = ?', p.p_id)
        anotar('equipo_anulado', p.p_id, yo)
        return { ok: true }
      })
    }),

    registro_listar: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, () => ({
      visto: Number(ajuste('registro_visto') ?? 0),
      registro: todos<{ id: number; fecha: number; tipo: string; equipo: string | null; usuario_id: string | null; detalle: string; alerta: number }>(`
        select r.id, r.fecha, r.tipo, e.nombre equipo, r.usuario_id, r.detalle, r.tipo in ${SOSPECHOSOS} alerta
        from registro r left join equipos e on e.id = r.equipo_id where ? = 0 or r.tipo in ${SOSPECHOSOS} order by r.id desc limit 200`, p.p_solo_alertas === true ? 1 : 0),
    })),
    registro_visto: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (): { ok: true } => {
      const id = Number.isSafeInteger(p.p_id) ? (p.p_id as number) : 0
      if (id > Number(ajuste('registro_visto') ?? 0)) fijar('registro_visto', String(id))
      return { ok: true }
    }),

    // ---------- Personas ----------
    /** Primera vez: personas, perfiles, carta y mesas entran juntos, o no entra nada. */
    crear_local(equipo: Equipo, p: Objeto): { ok: true } | Falla {
      const problema = problemaPin(p.p_pin)
      if (problema) return { error: problema }
      if (![p.p_perfiles, p.p_usuarios, p.p_cambios].every(Array.isArray)) return { error: 'Envío no válido.' }
      try {
        return juntos(() => {
          if (api.estado().listo) return { error: 'El local ya estaba creado. Vuelve a autorizar este equipo.' }
          for (const x of p.p_perfiles) escribir('perfiles', String(x.id), x)
          for (const { pinHash: _p, sal: _s, sinPin: _n, ...x } of p.p_usuarios) escribir('usuarios', String(x.id), x)
          ponerPin(String(p.p_admin), p.p_pin)
          if (!quedaAdmin()) throw new Rechazo(SIN_ADMIN)
          for (const c of p.p_cambios as Cambio[]) {
            if (!COMPARTIDAS.has(c.t) || c.op !== 'alta' || c.ruta?.length || !esObjeto(c.v)) throw new Rechazo('Envío no válido.')
            escribir(c.t, String(c.id), { ...c.v, id: c.id })
          }
          anotar('local_creado', equipo.id, String(p.p_admin))
          return { ok: true as const }
        })
      } catch (e) {
        if (e instanceof Rechazo) return { error: e.message }
        throw e
      }
    },
    leer_equipo: () => ({
      usuarios: lista<Usuario>('usuarios').sort((a, b) => (a.id < b.id ? -1 : 1)).map((datos) => ({ datos, borrado: false, tiene_pin: !!uno('select 1 from pins where usuario_id = ?', datos.id) })),
      perfiles: lista<Perfil>('perfiles').map((datos) => ({ datos, borrado: false })),
    }),
    iniciar_turno: (equipo: Equipo, p: Objeto): { token: string; turno: Turno } | Falla => juntos(() => {
      const id = texto(p.p_usuario, 20)
      const problema = probarPin(id, p.p_pin)
      if (problema) { anotarPin(equipo, id, problema); return { error: problema } }
      hacer('delete from sesiones where vence < ?', Date.now())
      const token = randomBytes(32).toString('base64url')
      hacer('insert into sesiones values (?, ?, ?, ?)', huella(token), id, equipo.id, Date.now() + SESION_MS)
      conocer(equipo, id)
      hacer('insert or replace into atiende values (?, ?)', equipo.id, id)
      anotar('ingreso', equipo.id, id)
      let turno = lista<Turno>('turnos').filter((t) => t.usuarioId === id && !t.fin).sort((a, b) => (a.inicio < b.inicio ? 1 : -1))[0]
      if (!turno) { turno = { id: randomUUID(), usuarioId: id, inicio: iso() }; escribir('turnos', turno.id, turno) }
      return { token, turno }
    }),
    cerrar_sesion: (equipo: Equipo, p: Objeto): { ok: true } => juntos(() => {
      const yo = quien(equipo, p.p_token)
      if (!yo) return { ok: true }
      hacer('delete from sesiones where token = ?', huella(p.p_token))
      if (p.p_terminar === true) hacer('delete from atiende where usuario_id = ?', yo)
      if (p.p_terminar === true) for (const t of lista<Turno>('turnos')) if (t.usuarioId === yo && !t.fin) escribir('turnos', t.id, { ...t, fin: iso() })
      return { ok: true }
    }),
    autorizar_accion: (equipo: Equipo, p: Objeto): { error?: string; codigo?: string; autorizacion?: Autorizacion } => juntos(() => {
      const yo = quien(equipo, p.p_token)
      if (!yo) return SIN_SESION
      const [apruebaId, permiso] = [texto(p.p_aprueba, 20), texto(p.p_permiso, 40) as PermisoAutorizacion]
      if (!permiso.startsWith('aut_') || !autorizado(apruebaId, permiso)) return { error: 'Esa persona no puede aprobar esta acción.' }
      const error = probarPin(apruebaId, p.p_pin)
      if (error) anotarPin(equipo, apruebaId, error)
      else conocer(equipo, apruebaId)
      const autorizacion: Autorizacion = {
        id: randomUUID(), fecha: iso(), permiso, detalle: texto(p.p_detalle, 300), ...(Number.isFinite(p.p_monto) && { monto: p.p_monto as number }),
        solicitaId: yo, apruebaId, resultado: error ? 'rechazada' : 'aprobada', usada: false,
      }
      escribir('autorizaciones', autorizacion.id, autorizacion)
      return { ...(error && { error }), autorizacion }
    }),
    /** Solo quien toma pedidos puede ver la ficha de un cliente, y de a un teléfono por vez. */
    buscar_cliente: (equipo: Equipo, p: Objeto): { ficha?: FichaCliente } | Falla => {
      const yo = quien(equipo, p.p_token)
      if (!yo) return SIN_SESION
      if (!autorizado(yo, 'pedidos')) return { error: 'Tu perfil no puede ver clientes.' }
      return { ficha: fichaDe(cuentasDe(p.p_clave, 60)) }
    },
    /** De a páginas y soltando el turno entre una y otra: un año de ventas no puede dejar esperando a la cocina. */
    estadisticas: async (equipo: Equipo, p: Objeto): Promise<{ datos: Estadisticas } | Falla> => {
      const yo = quien(equipo, p.p_token)
      if (!yo) return SIN_SESION
      if (!autorizado(yo, 'configurar')) return { error: 'Solo quien administra el local puede ver las estadísticas.' }
      const fecha = (x: unknown) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x))
      if (!fecha(p.p_desde) || !fecha(p.p_hasta) || p.p_desde > p.p_hasta || Date.parse(p.p_hasta) - Date.parse(p.p_desde) > 366 * DIA) return { error: 'Elige un período de hasta un año.' }
      const a = acumular({
        config: lista<Config>('config')[0], dias: lista('dias'), productos: lista('productos'), categorias: lista('categorias'), insumos: lista('insumos'), mesas: lista('mesas'), zonas: lista('zonas'),
      }, p.p_desde, p.p_hasta)
      // La jornada puede terminar de madrugada y la hora se guarda en UTC: se toma margen y después se filtra por jornada.
      const [desde, hasta] = [new Date(Date.parse(p.p_desde) - 2 * DIA).toISOString(), new Date(Date.parse(p.p_hasta) + 3 * DIA).toISOString()]
      for (let ultima = ''; ;) {
        const fs = todos<{ id: string; datos: string }>("select id, datos from filas where t = 'cuentas' and borrado = 0 and id > ? and json_extract(datos, '$.cerradaEn') between ? and ? order by id limit 200", ultima, desde, hasta)
        for (const f of fs) a.sumar(JSON.parse(f.datos) as Cuenta)
        if (fs.length < 200) return { datos: a.resultado() }
        ultima = fs[fs.length - 1].id
        await new Promise((r) => setImmediate(r))
      }
    },
    /** Deja las ventas y quita nombre, teléfono y dirección. Los respaldos anteriores los conservan hasta que se renuevan. */
    borrar_cliente: (equipo: Equipo, p: Objeto): { ok: true } | Falla => juntos(() => {
      const yo = quien(equipo, p.p_token)
      if (!yo) return SIN_SESION
      if (!autorizado(yo, 'configurar')) return { error: 'Solo quien configura el local puede borrar clientes.' }
      const cs = cuentasDe(p.p_clave, -1)
      if (cs.some((c) => c.estado !== 'cerrada' && c.estado !== 'anulada')) return { error: 'Tiene un pedido en curso. Bórralo cuando se cierre.' }
      for (const c of cs) {
        escribir('cuentas', c.id, olvidar(c))
        for (const k of todos<{ datos: string }>("select datos from filas where t = 'comandas' and borrado = 0 and json_extract(datos, '$.cuentaId') = ?", c.id)) { const v = JSON.parse(k.datos) as Comanda; escribir('comandas', v.id, olvidarComanda(v)) }
      }
      anotar('cliente_borrado', equipo.id, yo)
      return { ok: true }
    }),
    guardar_usuario: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo): { id: string } | Falla => {
      const u = esObjeto(p.p_usuario) ? p.p_usuario : {}
      const nombre = texto(u.nombre, 60)
      const activo = u.activo !== false
      if (!nombre) return { error: 'Escribe un nombre.' }
      if (!lista<Perfil>('perfiles').some((x) => x.id === u.perfilId)) return { error: 'Elige un perfil.' }
      if (u.permisosPropios != null && !Array.isArray(u.permisosPropios)) return { error: 'Permisos no válidos.' }
      if (p.p_pin != null) { const e = problemaPin(p.p_pin); if (e) return { error: e } } else if (!u.id) return { error: 'Asigna un PIN de 6 dígitos.' }
      if (u.id === yo && !activo) return { error: 'No puedes desactivar tu propio perfil.' }
      if (u.id && !usuario(String(u.id))) return { error: 'Esa persona ya no existe.' }
      return guardarSiQuedaAdmin(() => {
        const mayor = Math.max(0, ...lista<Usuario>('usuarios').map((x) => Number(x.id.slice(1)) || 0))
        const id = u.id ? String(u.id) : `#${String(mayor + 1).padStart(2, '0')}`
        escribir('usuarios', id, { id, nombre, perfilId: u.perfilId, activo, ...(u.permisosPropios && { permisosPropios: u.permisosPropios }) })
        if (p.p_pin != null) ponerPin(id, p.p_pin)
        if (!activo || (p.p_pin != null && id !== yo)) {
          hacer('delete from sesiones where usuario_id = ?', id)
          hacer('delete from atiende where usuario_id = ?', id)
        }
        anotar(activo ? 'persona_guardada' : 'persona_quitada', equipo.id, yo, id)
        return { id }
      })
    }),
    guardar_perfil: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo): { ok: true } | Falla => {
      const x = esObjeto(p.p_perfil) ? p.p_perfil : {}
      const nombre = texto(x.nombre, 60)
      if (!nombre) return { error: 'Escribe un nombre para el perfil.' }
      if (!Array.isArray(x.permisos)) return { error: 'Permisos no válidos.' }
      if (!lista<Perfil>('perfiles').some((k) => k.id === x.id)) return { error: 'Ese perfil ya no existe.' }
      return guardarSiQuedaAdmin(() => {
        escribir('perfiles', x.id, { id: x.id, nombre, permisos: x.permisos, vistaSimple: x.vistaSimple === true })
        anotar('perfil_guardado', equipo.id, yo, x.id)
        return { ok: true as const }
      })
    }),

    // ---------- Sincronización ----------
    /** Recibe lo pendiente de un equipo y le devuelve lo que cambió. Se puede repetir sin riesgo: cada movimiento se aplica una vez. */
    sincronizar(equipo: Equipo, p: Objeto): Falla | { vistos: string[]; rechazos: { id: string; motivo: string }[]; filas: Fila[]; cursor: number; mas: boolean; alertas?: number } {
      const ms = p.p_movimientos as Movimiento[]
      const cursor = p.p_cursor as number
      if (!Array.isArray(ms) || ms.length > 300 || !Number.isSafeInteger(cursor) || cursor < 0
        || ms.some((m) => !esObjeto(m) || typeof m.id !== 'string' || !m.id || typeof m.usuarioId !== 'string' || !Array.isArray(m.cambios) || !m.cambios.every(esObjeto)))
        return { error: 'Envío no válido.' }
      return juntos(() => {
        const yo = quien(equipo, p.p_token)
        const rechazos: { id: string; motivo: string }[] = []
        const deVuelta = new Map<string, Fila>()
        for (const m of ms) {
          const previo = uno<{ rechazo: string | null }>('select rechazo from movimientos where id = ?', m.id)
          let motivo = previo?.rechazo ?? undefined
          if (!previo) {
            try {
              juntos(() => aplicar(equipo, m))
            } catch (e) {
              // Un movimiento imposible no debe trancar la cola; un disco lleno, sí: se reintenta después.
              if (!(e instanceof Rechazo) && !(e instanceof TypeError)) throw e
              motivo = e instanceof Rechazo ? e.message : 'El servidor no pudo aplicar el cambio.'
            }
            hacer('insert into movimientos values (?, ?, ?, ?, ?, ?, ?)', m.id, m.usuarioId, equipo.id, Date.now(), yo === m.usuarioId ? 1 : 0, motivo ?? null, motivo ? JSON.stringify(m.cambios) : null)
          }
          if (!motivo) continue
          if (!previo && /permiso|aprobación|nunca ha entrado|no se puede|no es válido/.test(motivo)) anotar('cambio_rechazado', equipo.id, usuario(m.usuarioId) ? m.usuarioId : null, motivo)
          rechazos.push({ id: m.id, motivo })
          // De lo rechazado se devuelve cómo está de verdad, para que el equipo deshaga su versión.
          for (const { t, id } of m.cambios) {
            if (!COMPARTIDAS.has(t) || typeof id !== 'string') continue
            const f = leer(t, id)
            deVuelta.set(`${t} ${id}`, f && !f.borrado ? { t, id, datos: f.datos } : { t, id, borrado: true })
          }
        }
        const n = novedades(cursor)
        return { vistos: ms.map((m) => m.id), rechazos, ...(yo && autorizado(yo, 'equipo') && { alertas: alertas() }), filas: [...n.filas, ...deVuelta.values()], cursor: n.cursor, mas: n.mas }
      })
    },
    /** Lo que le toca a quien usa este equipo, aunque lo tenga bloqueado: hasta que termine su turno o entre otra persona. */
    avisosDe(equipoId: string, ahora = new Date()): { usuario: string | null; avisos: Aviso[] } {
      const u = usuario(uno<{ usuario_id: string }>('select usuario_id from atiende where equipo_id = ?', equipoId)?.usuario_id ?? '')
      if (!u?.activo) return { usuario: null, avisos: [] }
      const rev = api.rev()
      if (paraAvisos?.rev !== rev) {
        const recientes = <T>(t: string, donde: string, ...v: any[]) => todos<{ datos: string }>(`select datos from filas where t = ? and borrado = 0 and ${donde} order by orden`, t, ...v).map((x) => JSON.parse(x.datos) as T)
        paraAvisos = { rev, datos: {
          config: leer('config', 'config')?.datos as Config, estaciones: lista('estaciones'), mesas: lista('mesas'),
          cuentas: recientes('cuentas', "json_extract(datos, '$.estado') in ('abierta', 'pidiendo_cuenta')"),
          comandas: recientes('comandas', 'cambiado > ?', ahora.getTime() - 6 * 3600_000),
        } }
      }
      return { usuario: u.nombre, avisos: paraAvisos.datos.config ? avisosPara(paraAvisos.datos, u, ahora) : [] }
    },
    // ---------- Práctica y puesta en marcha ----------
    practicaDesde(ms?: number | null): number | undefined {
      if (ms === null) hacer("delete from ajustes where clave = 'practica'")
      else if (ms) fijar('practica', String(ms))
      return Number(ajuste('practica')) || undefined
    },
    enCurso: () => ({
      cuentas: lista<{ estado: string }>('cuentas').filter((c) => c.estado === 'abierta' || c.estado === 'pidiendo_cuenta').length,
      cajas: lista<{ cerradaEn?: string }>('cajas').filter((c) => !c.cerradaEn).length,
    }),
    sumarEquipo: (e: Equipo) => hacer('insert or ignore into equipos values (?, ?, ?, ?, ?, null)', e.id, e.nombre, `copia ${e.id}`, Date.now(), Date.now()),
    /** Misma carta, mesas, personas y PIN; sin ventas y con otra identidad. Las llaves de los equipos se quedan solo en el original. */
    async copiarParaPractica(destino: string): Promise<void> {
      await backup(db, destino)
      const c = new DatabaseSync(destino)
      try {
        c.exec(`pragma foreign_keys = off; begin;
          delete from filas where t in ${DE_VENTAS}; delete from sesiones; delete from atiende; delete from codigos; delete from movimientos; delete from registro;
          update equipos set llave = 'copia ' || id; delete from ajustes where clave in ('practica', 'clave_respaldo', 'respaldo', 'registro_visto', 'local'); commit; vacuum;`)
      } finally { c.close() }
    },
    /** Borra las ventas y conserva la carta, las mesas y las personas. Con otra identidad, cada equipo descarga todo de nuevo y no puede reenviar lo borrado. */
    empezarDeCero: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo): { ok: true } | Falla => {
      if (!autorizado(yo, 'configurar')) return { error: 'Tu perfil no puede cambiar la configuración.' }
      const problema = probarPin(yo, p.p_pin)
      if (problema) { anotarPin(equipo, yo, problema); return { error: problema, codigo: 'pin' } }
      return juntos(() => {
        const n = uno<{ n: number }>("select count(*) n from filas where t = 'cuentas' and borrado = 0")!.n
        db.exec(`delete from filas where t in ${DE_VENTAS}`)
        for (const { unionTemporal, unidaA, ...m } of lista<Objeto>('mesas')) if (unionTemporal) escribir('mesas', m.id, m)
        hacer('delete from sesiones')
        hacer('delete from atiende')
        fijar('local', randomUUID())
        siguienteRev()
        anotar('empezo_de_cero', equipo.id, yo, `${n} cuentas borradas`)
        return { ok: true }
      })
    }),

    // ---------- Traspaso ----------
    /**
     * Reemplaza carta, mesas, inventario, configuración y ventas por las de la versión anterior. Quien ya tiene PIN aquí se
     * queda como está: nadie hereda el PIN de otra persona. respaldos.ts guarda antes una copia.
     */
    traspasar: (equipo: Equipo, p: Objeto) => comoAdmin(equipo, p.p_token, (yo): { ok: true; sinPin: string[] } | Falla => {
      if (!autorizado(yo, 'configurar')) return { error: 'Tu perfil no puede cambiar la configuración.' }
      const conId = (x: unknown): x is Objeto => esObjeto(x) && typeof x.id === 'string' && !!x.id && x.id.length <= 100
      const cambios = p.p_cambios as Cambio[]
      if (!Array.isArray(p.p_usuarios) || !p.p_usuarios.every(conId) || !Array.isArray(p.p_perfiles) || !p.p_perfiles.every((x: unknown) => conId(x) && typeof x.nombre === 'string' && Array.isArray(x.permisos))
        || !Array.isArray(cambios) || !cambios.every((c) => conId(c) && COMPARTIDAS.has(c.t) && c.op === 'alta' && !c.ruta?.length && esObjeto(c.v)) || !cambios.some((c) => c.t === 'config'))
        return { error: 'El archivo no es válido.' }
      const abiertas = lista<{ estado: string }>('cuentas').filter((c) => c.estado === 'abierta' || c.estado === 'pidiendo_cuenta').length
      if (abiertas && p.p_descartar !== true)
        return { error: abiertas === 1 ? 'Hay 1 cuenta abierta en este servidor. Ciérrala antes, o descártala si es una prueba.' : `Hay ${abiertas} cuentas abiertas en este servidor. Ciérralas antes, o descártalas si son pruebas.`, codigo: 'abiertas' }
      return guardarSiQuedaAdmin(() => {
        const nuevaFila = (t: string, id: string, datos: Objeto, cuando = Date.now()) => {
          hacer('delete from filas where t = ? and id = ?', t, id)
          escribir(t, id, datos)
          // Lo cerrado hace días conserva su fecha: queda en el PC sin llenar los celulares.
          hacer('update filas set cambiado = ? where t = ? and id = ?', cuando, t, id)
        }
        for (const x of p.p_perfiles as Perfil[]) escribir('perfiles', x.id, { id: x.id, nombre: texto(x.nombre, 60), permisos: x.permisos, vistaSimple: x.vistaSimple === true })
        const perfiles = lista<Perfil>('perfiles')
        const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
        const conPin = (id: string) => !!uno('select 1 from pins where usuario_id = ?', id)
        const ids = new Map<string, string>()
        const sinPin: string[] = []
        const propios = lista<Usuario>('usuarios')
        for (const u of p.p_usuarios as Usuario[]) {
          const nombre = texto(u.nombre, 60) || u.id
          const mismo = u.id === yo ? usuario(yo) : propios.find((x) => conPin(x.id) && igual(x.nombre, nombre))
          if (mismo) { ids.set(u.id, mismo.id); continue }
          const ocupados = new Set([...lista<Usuario>('usuarios').filter((x) => conPin(x.id)).map((x) => x.id), ...ids.values()])
          // Traído antes con otro número: se actualiza, no se duplica.
          let id = propios.find((x) => igual(x.nombre, nombre) && !ocupados.has(x.id))?.id ?? u.id
          if (ocupados.has(id) || !/^#\d{2,}$/.test(id)) {
            const mayor = Math.max(0, ...[...lista<Usuario>('usuarios'), ...(p.p_usuarios as Usuario[])].map((x) => Number(x.id.slice(1)) || 0), ...[...ids.values()].map((x) => Number(x.slice(1)) || 0))
            id = `#${String(mayor + 1).padStart(2, '0')}`
          }
          ids.set(u.id, id)
          escribir('usuarios', id, {
            id, nombre, perfilId: perfiles.some((x) => x.id === u.perfilId) ? u.perfilId : perfiles[perfiles.length - 1].id, activo: u.activo !== false,
            ...(Array.isArray(u.permisosPropios) && { permisosPropios: u.permisosPropios }),
          })
          if (u.activo !== false) sinPin.push(`${nombre} ${id}`)
        }
        // Las ventas siguen a nombre de quien las hizo, aunque aquí tenga otro número.
        const cambiados = new Map([...ids].filter(([a, b]) => a !== b))
        const traducir = (x: unknown): unknown =>
          typeof x === 'string' ? cambiados.get(x) ?? x : Array.isArray(x) ? x.map(traducir) : esObjeto(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, traducir(v)])) : x
        const llegan = new Set(cambios.map((c) => `${c.t} ${c.id}`))
        for (const f of todos<{ t: string; id: string; datos: string }>("select t, id, datos from filas where borrado = 0 and t not in ('usuarios', 'perfiles', 'turnos')"))
          if (COMPARTIDAS.has(f.t) && !llegan.has(`${f.t} ${f.id}`)) escribir(f.t, f.id, JSON.parse(f.datos), true)
        for (const c of cambios) {
          const v = { ...(cambiados.size ? (traducir(c.v) as Objeto) : (c.v as Objeto)), id: c.id } as Objeto
          if (c.t === 'turnos' && !v.fin) continue
          nuevaFila(c.t, c.id, v, fechaDe(c.t, v))
        }
        anotar('datos_traspasados', equipo.id, yo, `${cambios.filter((c) => c.t === 'productos').length} productos, ${cambios.filter((c) => c.t === 'cuentas').length} cuentas`)
        return { ok: true as const, sinPin }
      })
    }),

    // ---------- Respaldos ----------
    comoAdmin, anotar,
    /** Se crea una vez y se anota en papel: con ella se recupera el local en otro PC. */
    claveRespaldo(): string {
      let c = ajuste('clave_respaldo')
      if (!c) {
        c = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => LETRAS[randomInt(LETRAS.length)]).join('')).join('-')
        fijar('clave_respaldo', c)
      }
      return c
    },
    estadoRespaldo(nuevo?: { ultimo?: number; externo?: number; error?: string }): { ultimo?: number; externo?: number; error?: string } {
      if (nuevo) fijar('respaldo', JSON.stringify(nuevo))
      return JSON.parse(ajuste('respaldo') ?? '{}')
    },
    /** Copia coherente aunque se esté vendiendo. No lleva llaves de equipos ni sesiones. */
    async copiar(destino: string): Promise<void> {
      api.claveRespaldo()
      await backup(db, destino)
      const c = new DatabaseSync(destino)
      try {
        c.exec(`pragma journal_mode = delete; pragma foreign_keys = off; ${['sesiones', 'atiende', 'conocidos', 'codigos', 'equipos'].map((t) => `delete from ${t};`).join(' ')} vacuum;`)
      } finally { c.close() }
    },
    /** Solo en un servidor sin local. Los equipos se autorizan de nuevo. */
    restaurar(archivo: string, equipo: Equipo): { ok: true } | Falla {
      db.prepare('attach ? as copia').run(archivo)
      try {
        return juntos(() => {
          if (api.estado().listo) return { error: 'Este servidor ya tiene un local.' }
          for (const [t, c] of [
            ['filas', 't, id, datos, borrado, rev, orden, cambiado'], ['pins', 'usuario_id, sal, clave, fallos, hasta'],
            ['movimientos', 'id, usuario_id, equipo_id, recibido, con_sesion, rechazo, cambios'],
          ]) db.exec(`delete from main.${t}; insert into main.${t} (${c}) select ${c} from copia.${t}`)
          db.exec("insert into main.registro (fecha, tipo, equipo_id, usuario_id, detalle) select fecha, tipo, null, usuario_id, detalle from copia.registro order by id")
          db.exec("insert into main.ajustes select clave, valor from copia.ajustes where clave in ('rev', 'clave_respaldo') on conflict (clave) do update set valor = excluded.valor")
          if (!quedaAdmin()) throw new Rechazo(SIN_ADMIN)
          anotar('respaldo_restaurado', equipo.id)
          fijar('registro_visto', String(uno<{ n: number }>('select coalesce(max(id), 0) n from registro')!.n))
          return { ok: true as const }
        })
      } catch (e) {
        if (e instanceof Rechazo) return { error: e.message }
        throw e
      } finally { db.exec('detach copia') }
    },
    cerrar: () => db.close(),
  }
  function guardarSiQuedaAdmin<T>(f: () => T): T | Falla {
    try {
      return juntos(() => {
        const r = f()
        if (!quedaAdmin()) throw new Rechazo(SIN_ADMIN)
        return r
      })
    } catch (e) {
      if (e instanceof Rechazo) return { error: e.message }
      throw e
    }
  }
  return api
}

/** Cuándo terminó algo que ya se cerró. Lo que sigue en curso cuenta como de ahora. */
function fechaDe(t: string, v: Objeto): number {
  const f = t === 'cuentas' || t === 'cajas' ? v.cerradaEn : t === 'comandas' ? v.creadaEn : t === 'turnos' ? v.fin : t === 'reservas' && v.estado !== 'pendiente' ? v.fechaHora : ['autorizaciones', 'movimientos_stock', 'compras', 'cierres', 'salidas'].includes(t) ? v.fecha : undefined
  const n = Date.parse(f)
  return Number.isFinite(n) ? Math.min(n, Date.now()) : Date.now()
}

const esObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x)
function validarForma(m: Movimiento): void {
  for (const c of m.cambios) {
    const ruta = c.ruta ?? []
    const entera = Array.isArray(ruta) && !ruta.length
    if (!COMPARTIDAS.has(c.t) || typeof c.id !== 'string' || !c.id || !['alta', 'baja', 'poner', 'quitar', 'sumar'].includes(c.op) || !rutaValida(ruta)
      || (entera ? c.op !== 'alta' && c.op !== 'baja' : typeof ruta[0] !== 'string') || (entera && c.op === 'alta' && !esObjeto(c.v)) || (c.op === 'sumar' && !Number.isFinite(c.v)))
      throw new Rechazo('El cambio no es válido.')
    // «lineas», «pagos» e «items» solo se tocan de a uno: reemplazar la lista completa saltaría las reglas.
    if (!entera && ['lineas', 'pagos', 'items', 'movimientos', 'paradas'].includes(ruta[0] as string) && (typeof ruta[1] !== 'object' || (c.op === 'alta' && ruta.length === 2 && (!esObjeto(c.v) || c.v.id !== ruta[1].id))))
      throw new Rechazo('El cambio no es válido.')
  }
}
const PROHIBIDAS = ['__proto__', 'constructor', 'prototype']
const rutaValida = (r: unknown): boolean =>
  Array.isArray(r) && r.length <= 8 && r.every((x) => (typeof x === 'string' ? !!x && !PROHIBIDAS.includes(x) : esObjeto(x) && typeof x.id === 'string'))

/** Lo único que un equipo puede pedir. */
export const FUNCIONES = [
  'crear_local', 'leer_equipo', 'iniciar_turno', 'cerrar_sesion', 'autorizar_accion', 'guardar_usuario', 'guardar_perfil', 'sincronizar',
  'buscar_cliente', 'borrar_cliente', 'estadisticas', 'registro_listar', 'registro_visto', 'equipos_listar', 'equipos_codigo', 'equipos_anular',
] as const

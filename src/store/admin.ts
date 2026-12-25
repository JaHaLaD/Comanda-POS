import { alcanceDe, armarCierre, arqueoDe } from '../domain/cierre'
import { pagado } from '../domain/cuenta'
import { abierta, lugarLibre } from '../domain/mesas'
import type { Plan } from '../domain/planilla'
import { conPlantilla, type IdPlantilla } from '../domain/plantillas'
import { CENTRAL, migrarBodegas } from '../domain/stock'
import { completar } from '../domain/traspaso'
import type { Tiempos } from '../domain/tiempos'
import type { Categoria, Config, Datos, Insumo, ItemReceta, Producto, Promocion } from '../domain/types'
import { normalizar } from '../lib/formato'
import { uid } from '../lib/id'
import { vinculado } from './almacen'
import { ahoraIso, autorizacionValida, cajaAbierta, moverStock, usarAutorizacion, type Fallo, type Get, type Set } from './base'
import { datosDePrueba } from './seed'

/** Efectivo que debería haber en el cajón. */
export function efectivoEsperado(s: Datos, cajaId: string): number {
  const caja = s.cajas.find((c) => c.id === cajaId)
  return caja ? arqueoDe(caja, s.cuentas.flatMap((c) => c.pagos), s.salidas).esperado : 0
}

const guardarEn = <T extends { id: string }>(lista: T[], x: T) => {
  const i = lista.findIndex((k) => k.id === x.id)
  if (i >= 0) lista[i] = x
  else lista.push(x)
}

const COMPARTIDO = 'Este equipo comparte sus datos con los demás: se traen desde Configuración → Respaldos, en Comanda Servidor.'

export const sliceAdmin = (set: Set, get: Get) => ({
  configurar: (c: Partial<Config>) =>
    set((s) => {
      if (c.bodega && c.bodega !== s.config.bodega) migrarBodegas(s.insumos, s.productos, c.bodega)
      Object.assign(s.config, c)
    }),

  guardarEstacion(id: string | undefined, nombre: string): Fallo {
    if (!nombre.trim()) return 'Escribe un nombre para la estación.'
    if (get().estaciones.some((e) => e.id !== id && e.nombre.toLowerCase() === nombre.trim().toLowerCase())) return 'Ya existe esa estación.'
    set((s) => guardarEn(s.estaciones, { ...s.estaciones.find((e) => e.id === id), id: id ?? uid(), nombre: nombre.trim() }))
  },
  tiemposEstacion: (id: string, tiempos: Tiempos) =>
    set((s) => { const e = s.estaciones.find((x) => x.id === id); if (e) e.tiempos = tiempos }),
  /** Productos, comandas y stock de la estación pasan a la de reemplazo. */
  eliminarEstacion(id: string, reemplazo: string): Fallo {
    if (id === reemplazo || !get().estaciones.some((e) => e.id === reemplazo)) return 'Elige otra estación para recibir sus productos.'
    set((s) => {
      for (const p of s.productos) for (const c of p.componentes) if (c.estacionId === id) c.estacionId = reemplazo
      for (const k of s.comandas) {
        for (const i of k.items) if (i.estacionId === id) i.estacionId = reemplazo
        if (k.notas[id]) {
          k.notas[reemplazo] = [k.notas[reemplazo], k.notas[id]].filter(Boolean).join(' · ')
          delete k.notas[id]
        }
      }
      for (const c of s.cuentas) {
        const n = c.notasEstacion
        if (!n?.[id]) continue
        n[reemplazo] = [n[reemplazo], n[id]].filter(Boolean).join(' · ')
        delete n[id]
      }
      for (const i of s.insumos)
        if (i.stock[id] !== undefined) {
          i.stock[reemplazo] = (i.stock[reemplazo] ?? 0) + i.stock[id]
          delete i.stock[id]
        }
      s.estaciones = s.estaciones.filter((e) => e.id !== id)
    })
  },

  guardarProducto(p: Producto): Fallo {
    if (!p.nombre.trim()) return 'Escribe el nombre del producto.'
    if (!(p.precio >= 0)) return 'El precio no es válido.'
    if (p.horario && !p.horario.dias.length) return 'Elige al menos un día para venderlo.'
    if (p.horario && (!p.horario.desde || !p.horario.hasta || p.horario.desde === p.horario.hasta)) return 'Revisa el horario de venta.'
    if (!p.componentes.length) return 'Agrega al menos un componente con su estación.'
    if (p.componentes.some((c) => !c.nombre.trim())) return 'Todos los componentes necesitan nombre.'
    if (p.pasos.some((x) => !x.titulo.trim() || !x.opciones.length || x.opciones.some((o) => !o.nombre.trim())))
      return 'Cada paso necesita título y opciones con nombre.'
    set((s) => guardarEn(s.productos, p))
  },
  eliminarProducto(id: string): Fallo {
    if (get().cuentas.some((c) => abierta(c) && c.lineas.some((l) => l.productoId === id))) return 'Hay cuentas abiertas con este producto. Desactívalo por ahora.'
    set((s) => {
      s.productos = s.productos.filter((p) => p.id !== id)
      for (const p of s.promociones) p.productoIds = p.productoIds.filter((x) => x !== id)
    })
  },
  alternarAgotado: (id: string) =>
    set((s) => {
      const p = s.productos.find((x) => x.id === id)
      if (p) p.agotadoManual = !p.agotadoManual
    }),
  guardarCategoria(c: Omit<Categoria, 'id'> & { id?: string }): Fallo {
    if (!c.nombre.trim()) return 'Escribe un nombre.'
    set((s) => guardarEn(s.categorias, { id: c.id ?? uid(), nombre: c.nombre.trim() }))
  },
  eliminarCategoria(id: string): Fallo {
    if (get().productos.some((p) => p.categoriaId === id)) return 'La categoría tiene productos. Muévelos primero.'
    set((s) => void (s.categorias = s.categorias.filter((c) => c.id !== id)))
  },

  guardarPromo(p: Promocion): Fallo {
    if (!p.nombre.trim()) return 'Escribe un nombre para la promoción.'
    if (!p.dias.length) return 'Elige al menos un día.'
    if (!p.desde || !p.hasta || p.desde === p.hasta) return 'Revisa el rango horario.'
    if (!p.categoriaIds.length && !p.productoIds.length) return 'Elige a qué categorías o productos aplica.'
    if (p.tipo === 'porcentaje' && !(p.valor > 0 && p.valor <= 100)) return 'El porcentaje debe estar entre 1 y 100.'
    if (p.tipo === 'precio_fijo' && !(p.valor >= 0)) return 'El precio no es válido.'
    set((s) => guardarEn(s.promociones, p))
  },
  eliminarPromo: (id: string) => set((s) => void (s.promociones = s.promociones.filter((p) => p.id !== id))),

  guardarInsumo(i: Omit<Insumo, 'id' | 'stock'> & { id?: string }): Fallo {
    if (!i.nombre.trim()) return 'Escribe el nombre del insumo.'
    if (get().insumos.some((x) => x.id !== i.id && normalizar(x.nombre).trim() === normalizar(i.nombre).trim())) return 'Ya existe un insumo con ese nombre.'
    if (i.rendimiento !== undefined && !(i.rendimiento >= 1 && i.rendimiento <= 100)) return 'El rendimiento debe estar entre 1 y 100%.'
    if (i.medidas?.some((m) => !m.nombre.trim() || !(m.cantidad > 0))) return 'Cada medida necesita nombre y cantidad.'
    // Las recetas escritas en esa medida siguen el cambio: «2 cucharadas» pasa a pesar lo nuevo.
    const usa = (r: { insumoId?: string; medida?: ItemReceta['medida'] }) => !!r.medida && r.insumoId === i.id
    const veces = (r: { cantidad?: number; medida?: ItemReceta['medida'] }) => {
      const m = i.medidas?.find((x) => x.id === r.medida!.id)
      if (m) r.cantidad = Math.round(r.medida!.veces * m.cantidad * 1000) / 1000
      else delete r.medida
    }
    const cambia = get().productos.some((p) => [...p.componentes.flatMap((c) => c.receta), ...p.pasos.flatMap((x) => x.opciones)].some((r) => usa(r) && (r.cantidad ?? 0) !== (r.medida!.veces * (i.medidas?.find((m) => m.id === r.medida!.id)?.cantidad ?? NaN))))
    const yo = get().usuarios.find((u) => u.id === get().usuarioId)
    if (cambia && !get().perfiles.find((p) => p.id === yo?.perfilId)?.permisos.includes('carta')) return 'Esa medida se usa en recetas: pide a alguien con permiso de Carta que la cambie.'
    set((s) => {
      for (const p of s.productos) {
        for (const c of p.componentes) for (const r of c.receta) if (usa(r)) veces(r)
        for (const x of p.pasos) for (const o of x.opciones) if (usa(o)) veces(o)
      }
      const previo = s.insumos.find((x) => x.id === i.id)
      guardarEn(s.insumos, { ...i, id: i.id ?? uid(), stock: previo?.stock ?? { [CENTRAL]: 0 } })
    })
  },
  eliminarInsumo(id: string): Fallo {
    const usado = get().productos.find(
      (p) => p.componentes.some((c) => c.receta.some((r) => r.insumoId === id)) || p.pasos.some((x) => x.opciones.some((o) => o.insumoId === id)),
    )
    if (usado) return `Se usa en la receta de «${usado.nombre}».`
    set((s) => void (s.insumos = s.insumos.filter((i) => i.id !== id)))
  },

  /** Aplica lo ya revisado en domain/planilla.ts. Lo que no venía en el archivo queda igual. */
  importarPlanilla(plan: Plan): Fallo {
    if (plan.mesas.length && !get().edicionPlano) return 'Primero autoriza la edición del plano.'
    set((s) => {
      const conNombre = (l: { id: string; nombre: string }[], nombre: string) => {
        const igual = l.find((x) => normalizar(x.nombre) === normalizar(nombre))
        if (igual) return igual.id
        const id = uid()
        l.push({ id, nombre })
        return id
      }
      for (const { id, categoria, estacionId, ...c } of plan.productos) {
        const definidos = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined))
        const p = s.productos.find((x) => x.id === id)
        const categoriaId = categoria && conNombre(s.categorias, categoria)
        if (p) {
          Object.assign(p, definidos, categoriaId && { categoriaId })
          if (estacionId && p.componentes.length === 1) p.componentes[0].estacionId = estacionId
        } else if (!id) s.productos.push({ id: uid(), activo: true, precio: 0, pasos: [], ...definidos, nombre: c.nombre, categoriaId: categoriaId!, componentes: [{ id: uid(), nombre: c.nombre, estacionId: estacionId!, receta: [] }] })
      }
      for (const { id, stock, ...c } of plan.insumos) {
        const definidos = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined))
        let i = s.insumos.find((x) => x.id === id)
        if (i) Object.assign(i, definidos)
        else if (!id) {
          s.insumos.push({ id: uid(), unidad: 'un', costo: 0, minimo: 0, ...definidos, nombre: c.nombre, stock: { [CENTRAL]: 0 } })
          i = s.insumos[s.insumos.length - 1]
        }
        if (i && stock !== undefined) moverStock(s, i.id, CENTRAL, stock - (i.stock[CENTRAL] ?? 0), 'Planilla de Excel')
      }
      const insumoId = (nombre: string) => s.insumos.find((x) => normalizar(x.nombre).trim() === normalizar(nombre).trim())?.id
      for (const r of plan.recetas ?? []) {
        const p = s.productos.find((x) => x.id === r.productoId)
        for (const { id, receta } of r.componentes) {
          const c = p?.componentes.find((x) => x.id === id)
          if (c) c.receta = receta.flatMap(({ insumo, ...x }) => { const i = insumoId(insumo); return i ? [{ insumoId: i, ...x }] : [] })
        }
        for (const { pasoId, opcionId, insumo, cantidad, medida } of r.opciones) {
          const o = p?.pasos.find((x) => x.id === pasoId)?.opciones.find((x) => x.id === opcionId)
          const i = insumoId(insumo)
          if (!o || !i) continue
          Object.assign(o, { insumoId: i, cantidad })
          if (medida) o.medida = medida
          else delete o.medida
        }
      }
      for (const { id, zona, ...c } of plan.mesas) {
        const definidos = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined))
        const m = s.mesas.find((x) => x.id === id)
        const zonaId = zona ? conNombre(s.zonas, zona) : undefined
        if (m) {
          if (zonaId && zonaId !== m.zonaId) Object.assign(m, { zonaId, ...lugarLibre(s.mesas.filter((x) => x.zonaId === zonaId)) })
          Object.assign(m, definidos)
        } else if (!id) {
          const z = zonaId ?? s.zonas[0].id
          s.mesas.push({ id: uid(), capacidad: 4, mesas: 1, forma: 'cuadrada', ...definidos, nombre: c.nombre, zonaId: z, ...lugarLibre(s.mesas.filter((x) => x.zonaId === z)) })
        }
      }
    })
  },
  /** Solo en un equipo suelto: con servidor, la carta se cambia allá con una copia previa. */
  usarPlantilla(id: IdPlantilla): Fallo {
    if (get().sinc.activa) return COMPARTIDO
    set((s) => void Object.assign(s, conPlantilla(s, id)))
  },

  abrirCaja(inicial: number): Fallo {
    if (cajaAbierta(get())) return 'Ya hay una caja abierta.'
    if (!(inicial >= 0)) return 'Indica el fondo inicial.'
    set((s) => void s.cajas.unshift({ id: uid(), abiertaEn: ahoraIso(), abiertaPor: s.usuarioId!, inicial, movimientos: [] }))
  },
  /** Los retiros exigen autorización; los ingresos no. */
  moverEfectivo(tipo: 'retiro' | 'ingreso', monto: number, motivo: string, autId?: string): Fallo {
    const s = get()
    const caja = cajaAbierta(s)
    if (!caja) return 'La caja está cerrada.'
    if (!(monto > 0)) return 'Indica un monto.'
    if (!motivo.trim()) return 'Indica el motivo.'
    if (tipo === 'retiro') {
      if (!autId || !autorizacionValida(s, autId, 'aut_retiro')) return 'El retiro necesita autorización.'
      if (monto > efectivoEsperado(s, caja.id)) return 'No hay tanto efectivo en la caja.'
    }
    set((d) => {
      const apruebaId = autId ? usarAutorizacion(d, autId) : undefined
      cajaAbierta(d)!.movimientos.unshift({ id: uid(), fecha: ahoraIso(), tipo, monto, motivo: motivo.trim(), usuarioId: d.usuarioId!, apruebaId })
    })
  },
  cerrarCaja(contado: number): Fallo {
    const s = get()
    const caja = cajaAbierta(s)
    if (!caja) return 'La caja ya está cerrada.'
    if (!(contado >= 0)) return 'Indica cuánto efectivo contaste.'
    const calle = s.salidas.filter((x) => !x.rendidaEn)
    if (calle.length) return `Falta que rinda ${[...new Set(calle.map((x) => x.repartidor))].join(', ')}. Hazlo en Pedidos, en la columna En camino.`
    const parciales = s.cuentas.filter((c) => abierta(c) && pagado(c) > 0)
    if (parciales.length) return `Hay ${parciales.length} cuenta(s) con pagos parciales sin cerrar.`
    const esperado = efectivoEsperado(s, caja.id)
    set((d) => {
      Object.assign(d.cajas.find((c) => c.id === caja.id)!, { cerradaEn: ahoraIso(), cerradaPor: d.usuarioId, contado, esperado })
      // El de la jornada espera a que cierre la última caja.
      if (alcanceDe(d) === 'jornada' && cajaAbierta(d)) return
      d.cierres.unshift(armarCierre(d, { id: uid(), cajaId: caja.id, usuarioId: d.usuarioId!, ahora: new Date() }))
    })
  },

  /** Con el equipo vinculado, las personas y sus permisos son los del servidor y no se tocan. */
  reiniciarDatos(): Fallo {
    if (get().sinc.activa) return COMPARTIDO
    set((s) => {
      const { usuarios, perfiles } = s
      Object.assign(s, datosDePrueba())
      if (vinculado()) { Object.assign(s, { usuarios, perfiles }); s.config.modoPruebas = false }
    })
  },
  importarDatos(json: string): Fallo {
    if (get().sinc.activa) return COMPARTIDO
    try {
      const d = JSON.parse(json) as Partial<Datos>
      completar(d)
      const base = datosDePrueba()
      for (const k of Object.keys(base) as (keyof Datos)[])
        if (d[k] === undefined || Array.isArray(d[k]) !== Array.isArray(base[k])) return 'El archivo no es un respaldo de Comanda.'
      // Un respaldo hecho en un equipo vinculado no trae PIN: cargarlo tal cual dejaría a todos afuera.
      const conservar = vinculado() || !d.usuarios!.some((u) => u.pinHash)
      set((s) => {
        const { usuarios, perfiles } = s
        for (const k of Object.keys(base) as (keyof Datos)[]) (s as unknown as Record<string, unknown>)[k] = d[k]
        if (conservar) Object.assign(s, { usuarios, perfiles })
        if (vinculado()) s.config.modoPruebas = false
        s.usuarioId = null
      })
    } catch {
      return 'No se pudo leer el archivo.'
    }
  },
})

import type { Celda, Hoja } from '../lib/xlsx'
import { CLIMAS, DIAS_SEMANA, diaSemana } from './dias'
import { CLASES, clasificar, jornadasConClima, jornadasPorDia, type Estadisticas } from './estadisticas'
import type { Clima } from './types'

const mayus = (t: string) => t[0].toLocaleUpperCase('es') + t.slice(1)
/** Las mismas tablas para Excel y CSV. */
export function hojasDe(e: Estadisticas): Hoja[] {
  const clase = new Map(clasificar(e.productos).filas.map((p) => [p.id, CLASES[p.clase].nombre]))
  const [porDia, porClima] = [jornadasPorDia(e), jornadasConClima(e)]
  return [
    { nombre: 'Días', anchos: [12, 12, 12, 10, 16, 12, 12, 24, 14, 36], filas: [
      ['Fecha', 'Día', 'Ventas', 'Cuentas', 'Personas en mesa', 'Clima', 'Temperatura', 'Feriado', 'Pago', 'Eventos'],
      ...e.dias.map((d): Celda[] => [d.jornada, mayus(DIAS_SEMANA[diaSemana(d.jornada)]), d.ventas, d.cuentas, d.personas, d.clima ? CLIMAS[d.clima] : '', d.temperatura ?? '', d.feriado ?? '', d.pago ?? '', d.eventos.join(', ')]),
    ] },
    { nombre: 'Día y hora', anchos: [12, 10, 16, 12, 22], filas: [
      ['Día', 'Hora', 'Venta total', 'Jornadas', 'Promedio por jornada'],
      ...[...e.calor].sort((a, b) => a.dia - b.dia || a.hora - b.hora).map((x): Celda[] => [mayus(DIAS_SEMANA[x.dia]), `${String(x.hora).padStart(2, '0')}:00`, x.venta, porDia[x.dia], Math.round(x.venta / porDia[x.dia])]),
    ] },
    { nombre: 'Zona y clima', anchos: [22, 14, 12, 16, 22], filas: [
      ['Zona', 'Clima', 'Jornadas', 'Venta total', 'Promedio por jornada'],
      ...e.zonas.flatMap((z) => (Object.keys(porClima) as Clima[]).map((c): Celda[] => [z.nombre, CLIMAS[c], porClima[c]!, z.climas[c] ?? 0, Math.round((z.climas[c] ?? 0) / porClima[c]!)])),
    ] },
    { nombre: 'Menú', anchos: [40, 24, 12, 14, 22, 12, 22], filas: [
      ['Producto', 'Categoría', 'Unidades', 'Venta', 'Margen por unidad', 'Margen %', 'Clasificación'],
      ...e.productos.map((p): Celda[] => [p.nombre, p.categoria, p.unidades, p.venta, p.margen ?? '', p.margenPct ?? '', clase.get(p.id) ?? 'Sin costo']),
    ] },
  ]
}
/** Punto y coma y marca UTF-8: así lo abre bien Excel en español. */
export const aCsv = (h: Hoja) => '\uFEFF' + h.filas.map((f) => f.map((c) => {
  if (typeof c === 'number') return String(c)
  // Un nombre que empieza como fórmula no debe ejecutarse al abrir el archivo.
  const t = /^[=+\-@\t\r]/.test(c ?? '') ? `'${c}` : (c ?? '')
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}).join(';')).join('\r\n')

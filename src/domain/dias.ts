import type { Clima, Contexto, Datos, Dia } from './types'

/** Contexto de cada jornada: el clima y los eventos se anotan; el feriado y la quincena se saben por la fecha. */

export const CLIMAS: Record<Clima, string> = { despejado: 'Despejado', nublado: 'Nublado', lluvia: 'Lluvia', viento: 'Viento' }
export const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const EVENTOS = ['Partido', 'Show', 'Grupo grande', 'Corte de luz']

const partes = (j: string) => j.split('-').map(Number) as [number, number, number]
/** 0 = lunes. */
export const diaSemana = (j: string) => { const [a, m, d] = partes(j); return (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7 }
export function sumarDias(j: string, n: number): string {
  const [a, m, d] = partes(j)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

function pascua(a: number): string {
  const [g, c, e] = [a % 19, Math.floor(a / 100), a % 100]
  const h = (19 * g + c - Math.floor(c / 4) - Math.floor((c - Math.floor((c + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (c % 4) + 2 * Math.floor(e / 4) - h - (e % 4)) % 7
  const m = Math.floor((g + 11 * h + 22 * l) / 451)
  const x = h + l - 7 * m + 114
  return `${a}-${String(Math.floor(x / 31)).padStart(2, '0')}-${String((x % 31) + 1).padStart(2, '0')}`
}
/** Día del solsticio de junio en hora de Chile continental (UTC-4). */
const solsticio = (a: number) => new Date(Date.UTC(2024, 5, 20, 16, 51) + (a - 2024) * 365.2422 * 86_400_000).toISOString().slice(0, 10)
/** San Pedro y Encuentro de Dos Mundos: de martes a jueves pasan al lunes de esa semana; el viernes, al lunes siguiente. */
const alLunes = (j: string) => { const d = diaSemana(j); return d >= 1 && d <= 3 ? sumarDias(j, -d) : d === 4 ? sumarDias(j, 3) : j }
const alViernes = (j: string) => { const d = diaSemana(j); return d === 1 ? sumarDias(j, -4) : d === 2 ? sumarDias(j, 2) : j }

const cache = new Map<number, Map<string, string>>()
/** Feriados nacionales de Chile. Los regionales y las elecciones se marcan a mano. */
export function feriadoDe(j: string): string | undefined {
  const a = partes(j)[0]
  let del = cache.get(a)
  if (!del) {
    const p = pascua(a)
    del = new Map<string, string>([
      [`${a}-01-01`, 'Año Nuevo'], ...(diaSemana(`${a}-01-02`) === 0 ? [[`${a}-01-02`, 'Año Nuevo'] as [string, string]] : []),
      [sumarDias(p, -2), 'Viernes Santo'], [sumarDias(p, -1), 'Sábado Santo'], [`${a}-05-01`, 'Día del Trabajo'], [`${a}-05-21`, 'Glorias Navales'],
      [solsticio(a), 'Pueblos Indígenas'], [alLunes(`${a}-06-29`), 'San Pedro y San Pablo'], [`${a}-07-16`, 'Virgen del Carmen'], [`${a}-08-15`, 'Asunción de la Virgen'],
      ...([0, 4].includes(diaSemana(`${a}-09-17`)) ? [[`${a}-09-17`, 'Fiestas Patrias'] as [string, string]] : []), [`${a}-09-18`, 'Fiestas Patrias'], [`${a}-09-19`, 'Fiestas Patrias'],
      ...(diaSemana(`${a}-09-20`) === 4 ? [[`${a}-09-20`, 'Fiestas Patrias'] as [string, string]] : []),
      [alLunes(`${a}-10-12`), 'Encuentro de Dos Mundos'], [alViernes(`${a}-10-31`), 'Iglesias Evangélicas'], [`${a}-11-01`, 'Todos los Santos'], [`${a}-12-08`, 'Inmaculada Concepción'], [`${a}-12-25`, 'Navidad'],
    ])
    cache.set(a, del)
  }
  return del.get(j)
}

/** Días en que la gente suele tener el sueldo o el anticipo recién pagado. */
export function pagoDe(j: string): string | undefined {
  const d = partes(j)[2]
  if (d >= 14 && d <= 16) return 'Quincena'
  return d <= 2 || partes(sumarDias(j, 2))[2] <= 2 ? 'Fin de mes' : undefined
}

export function contextoDe(j: string, dia?: Dia): Contexto {
  const feriado = dia?.feriado === false ? undefined : (feriadoDe(j) ?? (dia?.feriado ? 'Feriado' : undefined))
  const pago = pagoDe(j)
  return {
    ...(dia?.clima && { clima: dia.clima }), ...(dia?.temperatura !== undefined && { temperatura: dia.temperatura }),
    ...(feriado && { feriado }), ...(pago && { pago }), eventos: dia?.eventos ?? [],
  }
}
export const verClima = (c: Pick<Contexto, 'clima' | 'temperatura'>) => [c.clima && CLIMAS[c.clima], c.temperatura !== undefined && `${c.temperatura}°`].filter(Boolean).join(', ')
export const verContexto = (c: Contexto) => [verClima(c), c.feriado && (c.feriado === 'Feriado' ? 'Feriado' : `Feriado: ${c.feriado}`), c.pago, ...c.eventos].filter(Boolean).join(' · ')

/** Los que ya se usaron en el local van primero, del más reciente al más antiguo. */
export function eventosSugeridos(d: Pick<Datos, 'dias'>): string[] {
  const usados = [...d.dias].sort((a, b) => b.id.localeCompare(a.id)).flatMap((x) => x.eventos)
  const vistos = new Set<string>()
  return [...usados, ...EVENTOS].filter((x) => { const k = x.toLocaleLowerCase('es'); return !vistos.has(k) && !!vistos.add(k) }).slice(0, 8)
}

import { PLANTILLAS, type IdPlantilla } from '../../domain/plantillas'

export function ElegirPlantilla({ titulo, valor, onCambio }: { titulo: string; valor: IdPlantilla; onCambio: (id: IdPlantilla) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 font-semibold">{titulo}</legend>
      {PLANTILLAS.map((p) => (
        <label key={p.id} className={`flex cursor-pointer gap-3 rounded-xl border-2 p-3 ${valor === p.id ? 'border-accion bg-suave' : 'border-linea'}`}>
          <input type="radio" name="plantilla" checked={valor === p.id} onChange={() => onCambio(p.id)} className="mt-1 size-5 shrink-0 accent-(--accion)" />
          <span><strong className="block">{p.nombre}</strong><span className="block text-sm text-tinta2">{p.detalle}</span></span>
        </label>
      ))}
    </fieldset>
  )
}

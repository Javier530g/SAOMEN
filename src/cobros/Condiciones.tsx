import { useMemo, useState, type ReactElement } from 'react';
import type { CondicionesCobro, Id, MetodoPago, ParteCliente } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Modal } from '../componentes/Modal';
import { Icono } from '../componentes/Icono';
import { useEsMovil } from '../componentes/useMedia';
import { clientesDeCobros, condicionesDe, IVA_GENERAL, masIva, SIN_IVA, totalEscrito, type ClienteCobro, type ModoIva } from '../logica/cobros';
import { ahora } from '../logica/util';
import { ChipsMetodo } from './comunes';
import { DibujoIvaDentro, DibujoMasIva, DibujoSinIva, EcuacionIva } from './dibujosIva';

/**
 * Cómo se le cobra normalmente a cada cliente: con qué IVA (lo normal, con
 * el IVA incluido o sin IVA) y cómo suele pagar. Solo rellena lo nuevo: lo
 * que ya está apuntado no cambia.
 */

export interface Condiciones {
  /** El IVA de Ajustes (el de todos). */
  general: ModoIva;
  /** Lo guardado de un cliente, si tiene. */
  de(clave: string | undefined): CondicionesCobro | null;
  /** El IVA con el que se le escribe lo nuevo: el suyo o el de todos. */
  ivaDe(clave: string | undefined): ModoIva;
  /** Cómo suele pagar (null si no se sabe). */
  metodoDe(clave: string | undefined): MetodoPago | null;
}

export function useCondiciones(): Condiciones {
  const { datos } = useDatos();
  const lista = datos.condicionesCobro;
  const pct = datos.ajustes.iva.porDefecto;
  return useMemo(() => {
    const porId = new Map(lista.map((c) => [c.id, c]));
    const general = pct > 0 ? masIva(pct) : SIN_IVA;
    const de = (clave: string | undefined) => (clave ? (porId.get(clave) ?? null) : null);
    return {
      general,
      de,
      ivaDe: (clave) => de(clave)?.iva ?? general,
      metodoDe: (clave) => de(clave)?.metodo ?? null,
    };
  }, [lista, pct]);
}

/** El IVA de lo nuevo de un cliente de redes o web (el suyo o el de todos), para los formularios de fuera de Cobros. */
export function useIvaCliente(parte: ParteCliente, id: Id | null | undefined): ModoIva {
  const { datos } = useDatos();
  const cond = useCondiciones();
  return useMemo(() => {
    if (!id) return cond.general;
    const lista = clientesDeCobros(datos.clientes, datos.clientesWeb);
    return condicionesDe({ parte, clienteId: id }, lista, datos.condicionesCobro)?.iva ?? cond.general;
  }, [parte, id, datos.clientes, datos.clientesWeb, datos.condicionesCobro, cond.general]);
}

/** «Precio + IVA 21 %», «IVA incluido (21 %)» o «Sin IVA». */
export function textoIvaCliente(m: ModoIva): string {
  if (m.pct <= 0) return 'Sin IVA';
  return m.incluido ? `Con el IVA incluido (${m.pct} %)` : `Precio + IVA ${m.pct} %`;
}

/** Para la ficha, corto: «Precio + IVA», «IVA incluido» o «Sin IVA» (el % va aparte). */
export function textoIvaCorto(m: ModoIva): string {
  if (m.pct <= 0) return 'Sin IVA';
  return m.incluido ? 'IVA incluido' : 'Precio + IVA';
}

/** «por Bizum», «en efectivo»… para decirlo en una frase. */
export function comoPaga(m: MetodoPago): string {
  if (m === 'bizum') return 'por Bizum';
  if (m === 'efectivo') return 'en efectivo';
  if (m === 'tarjeta') return 'con tarjeta';
  if (m === 'otro') return 'de otra forma';
  return 'por transferencia';
}

/** «precio + IVA (21 %)», «con el IVA incluido (21 %)» o «sin IVA», dentro de una frase. */
function ivaEnFrase(m: ModoIva): string {
  if (m.pct <= 0) return 'sin IVA';
  return m.incluido ? `con el IVA incluido (${m.pct} %)` : `precio + IVA (${m.pct} %)`;
}

type Forma = 'mas' | 'dentro' | 'sin';
const formaDe = (m: ModoIva): Forma => (m.pct <= 0 ? 'sin' : m.incluido ? 'dentro' : 'mas');

const FORMAS: { forma: Forma; Dibujo: () => ReactElement; titulo: string; texto: string }[] = [
  { forma: 'mas', Dibujo: DibujoMasIva, titulo: 'Precio + IVA', texto: 'Lo normal: escribís vuestro precio y la app le suma el IVA.' },
  { forma: 'dentro', Dibujo: DibujoIvaDentro, titulo: 'Con el IVA incluido', texto: 'Le dais un precio cerrado y el IVA va dentro.' },
  { forma: 'sin', Dibujo: DibujoSinIva, titulo: 'Sin IVA', texto: 'No le cobráis IVA. Si dudáis, preguntad a la gestoría.' },
];

/**
 * El IVA de siempre de un cliente y cómo suele pagar, con preguntas y un
 * ejemplo. Cerrar no guarda nada.
 */
export function EditarCondiciones({ cliente, onCerrar }: { cliente: ClienteCobro; onCerrar: () => void }) {
  const { acciones } = useDatos();
  const aviso = useAviso();
  const esMovil = useEsMovil();
  const cond = useCondiciones();
  const guardada = cond.de(cliente.clave);
  const inicial = cond.ivaDe(cliente.clave);
  const [forma, setForma] = useState<Forma>(formaDe(inicial));
  const [pct, setPct] = useState(inicial.pct || cond.general.pct || IVA_GENERAL);
  const [metodo, setMetodo] = useState<MetodoPago | null>(guardada?.metodo ?? null);

  const modo: ModoIva = forma === 'sin' ? SIN_IVA : { pct, incluido: forma === 'dentro' };
  // Igual que el de todos: no se guarda aparte (así sigue a Ajustes si cambia).
  const comoTodos = modo.pct === cond.general.pct && modo.incluido === cond.general.incluido;
  const ejemplo = totalEscrito(30000, modo);

  function guardar() {
    const t = ahora();
    acciones.guardarCondiciones({
      id: cliente.clave,
      iva: comoTodos ? null : modo,
      metodo,
      creadoEn: guardada?.creadoEn ?? t,
      actualizadoEn: t,
    });
    aviso(
      `${cliente.nombre}: ${ivaEnFrase(modo)}${metodo ? ` · suele pagar ${comoPaga(metodo)}` : ''}`,
      'ok',
      () => acciones.guardarCondiciones(guardada ?? { id: cliente.clave, iva: null, metodo: null, creadoEn: t, actualizadoEn: t }),
    );
    onCerrar();
  }

  return (
    <Modal
      abierto
      completa={esMovil}
      titulo={`Cómo se le cobra a ${cliente.nombre}`}
      clase="crear-cobro"
      ancho={600}
      onCerrar={onCerrar}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar}>
            Guardar
          </button>
        </>
      }
    >
      <div className="paso-crear">
        <h2 className="pregunta-paso">¿Cómo le ponéis los precios?</h2>
        <div className="opciones-grandes opciones-tres" role="radiogroup" aria-label="IVA de este cliente">
          {FORMAS.map((f) => (
            <button key={f.forma} type="button" role="radio" aria-checked={forma === f.forma} className={`opcion-grande ${forma === f.forma ? 'activo' : ''}`} onClick={() => setForma(f.forma)}>
              <f.Dibujo />
              <b>{f.titulo}</b>
              <span>{f.texto}</span>
            </button>
          ))}
        </div>
        {forma !== 'sin' && (
          <div className="campo">
            <span className="campo-etiqueta">¿Qué IVA?</span>
            <div className="chips-filtro" role="radiogroup" aria-label="Tipo de IVA">
              {[21, 10, 4].map((x) => (
                <button key={x} type="button" role="radio" aria-checked={pct === x} className={`chip-filtro ${pct === x ? 'activo' : ''}`} onClick={() => setPct(x)}>
                  {x} %{x === IVA_GENERAL ? ' (el general)' : ''}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="ejemplo-iva">
          <span className="tenue pequeno">
            {forma === 'dentro' ? 'Por ejemplo, un precio cerrado de 300 €:' : 'Por ejemplo, si escribís 300 €:'}
          </span>
          <EcuacionIva total={ejemplo} pct={modo.pct} />
        </div>

        <h2 className="pregunta-paso pregunta-segunda">¿Cómo suele pagar?</h2>
        <ChipsMetodo valor={metodo} onCambiar={setMetodo} />
        <p className="tenue pequeno">Se pondrá solo al apuntar sus pagos (y se puede cambiar cada vez). Sin datos bancarios: solo la forma de pago.</p>

        <p className="aviso-suave">
          <Icono nombre="alerta" tam={16} />
          <span>Solo para lo nuevo: lo que ya está apuntado no cambia.</span>
        </p>
      </div>
    </Modal>
  );
}

import { useState } from 'react';
import type { FechaISO, Pieza } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { fechaCorta, nombreMes, sumarMeses } from '../logica/fechas';
import { conFecha, tituloVisible } from '../logica/piezas';
import { alMesSiguiente, choqueCon, correrHueco, diasLibres, inicioSugerencias } from '../logica/mover';
import { Modal } from './Modal';
import { Icono, ICONO_TIPO } from './Icono';
import { useAviso } from './Avisos';

const corto = (t: string) => (t.length > 28 ? `${t.slice(0, 27)}…` : t);

/**
 * Ventana «Mover»: cuando el cliente pide subir algo que no estaba previsto,
 * la pieza que ocupaba ese día pasa a otro día libre, empuja a las siguientes
 * un hueco, se va al mes que viene o se queda sin día.
 */
export function MoverPieza() {
  const { datos, acciones } = useDatos();
  const { piezaMoviendo, moverPieza } = useTrabajo();
  const aviso = useAviso();
  const avisarChoque = useAvisoChoque();
  const [otroDia, setOtroDia] = useState<FechaISO | ''>('');

  const p = datos.piezas.find((x) => x.id === piezaMoviendo);
  if (!p) return null;
  const cerrar = () => {
    setOtroDia('');
    moverPieza(null);
  };

  /** Guarda los cambios y ofrece deshacerlos. */
  function aplicar(cambios: Pieza[], texto: string) {
    const antes = cambios.map((c) => datos.piezas.find((x) => x.id === c.id)!);
    acciones.guardarPiezas(cambios);
    cerrar();
    aviso(texto, 'ok', () => acciones.guardarPiezas(antes));
  }

  function aDia(f: FechaISO) {
    if (!p) return;
    const movida = conFecha(p, f);
    aplicar([movida], `Movida al ${fechaCorta(f).toLowerCase()}`);
    // Si ese día ya había algo, se avisa (y se puede mover también).
    avisarChoque(movida);
  }

  const libres = diasLibres(p, datos.piezas, inicioSugerencias(p));
  const corrida = correrHueco(p, datos.piezas);
  const ultima = corrida[corrida.length - 1];
  const mesQueViene = nombreMes(sumarMeses(p.mes, 1), false);

  return (
    <Modal abierto titulo="Mover" onCerrar={cerrar} ancho={460}>
      <div className="mover">
        <p className="mover-pieza">
          <Icono nombre={ICONO_TIPO[p.tipo]} tam={18} />
          <strong>{tituloVisible(p)}</strong>
          <span className="tenue">{p.fecha ? fechaCorta(p.fecha) : 'Sin día'}</span>
        </p>

        <div className="mover-bloque">
          <span className="campo-etiqueta">Otro día</span>
          <div className="chips-filtro">
            {libres.map((f) => (
              <button key={f} className="chip-filtro" onClick={() => aDia(f)}>
                {fechaCorta(f)}
              </button>
            ))}
          </div>
          <form
            className="input-con-boton"
            onSubmit={(e) => {
              e.preventDefault();
              if (otroDia) aDia(otroDia);
            }}
          >
            <input type="date" value={otroDia} onChange={(e) => setOtroDia(e.target.value)} aria-label="Elegir día" />
            <button className="boton" type="submit" disabled={!otroDia}>
              Mover
            </button>
          </form>
        </div>

        {corrida.length > 1 && (
          <button
            className="mover-opcion"
            onClick={() => aplicar(corrida, `${corrida.length} piezas corridas un hueco`)}
          >
            <Icono nombre="der" />
            <span>
              <strong>Correr las siguientes</strong>
              <small>
                {corrida.length - 1} más avanzan un hueco · «{corto(tituloVisible(ultima))}» pasa a {mesQueViene}
              </small>
            </span>
          </button>
        )}

        <button
          className="mover-opcion"
          onClick={() => aplicar([alMesSiguiente(p)], `Pasada a ${mesQueViene}`)}
        >
          <Icono nombre="calendario" />
          <span>
            <strong>Pasar a {mesQueViene}</strong>
            <small>Sin día, para colocarla al planificar ese mes</small>
          </span>
        </button>

        {p.fecha && (
          <button className="mover-opcion" onClick={() => aplicar([conFecha(p, null)], 'Sin día asignado')}>
            <Icono nombre="cerrar" />
            <span>
              <strong>Dejar sin día</strong>
              <small>Sigue en {nombreMes(p.mes, false)}, sin fecha hasta que se decida</small>
            </span>
          </button>
        )}
      </div>
    </Modal>
  );
}

/**
 * Tras añadir o mover una pieza: si ese día el cliente ya tenía otra en el
 * mismo hueco, avisa y ofrece moverla. Devuelve si ha avisado.
 */
export function useAvisoChoque() {
  const { datos } = useDatos();
  const { moverPieza } = useTrabajo();
  const aviso = useAviso();
  return (p: Pieza): boolean => {
    const otra = choqueCon(p, datos.piezas);
    if (!otra || !p.fecha) return false;
    aviso(`El ${fechaCorta(p.fecha).toLowerCase()} ya estaba «${corto(tituloVisible(otra))}»`, 'ok', {
      texto: 'Moverla',
      alPulsar: () => moverPieza(otra.id),
    });
    return true;
  };
}

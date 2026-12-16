import { useMemo, useState } from 'react';
import type { Id, ParteCliente } from '../modelo/tipos';
import { useIr } from '../estado/Navegacion';
import { Icono } from '../componentes/Icono';
import { hoyISO } from '../logica/fechas';
import { formatoEuros, pendienteDe, resumenCobro } from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { useCobros } from './EstadoCobros';
import { HojaPlazo } from './HojaPlazo';
import { RachaMeses, TiraPlazos } from './visual';

/**
 * Lo de Cobros que se ve desde otras partes de la app: el cobro de un
 * proyecto (en su página) y lo que debe un cliente (en su ficha web).
 */

/** La clave de Cobros de un cliente de redes o web (con los enlazados, la misma). */
export function useClaveCobros(parte: ParteCliente, id: Id): string | null {
  const c = useCobros();
  return useMemo(() => c.clientes.find((x) => (parte === 'redes' ? x.redesId === id : x.webId === id))?.clave ?? null, [c.clientes, parte, id]);
}

/** El cobro de un proyecto: precio, lo cobrado y lo siguiente. */
export function BloqueCobroProyecto({ proyectoId, onPonerPrecio }: { proyectoId: Id; onPonerPrecio: () => void }) {
  const c = useCobros();
  const ir = useIr();
  const hoy = hoyISO();
  const id = `proyecto-${proyectoId}`;
  const presupuesto = c.presupuestos.find((x) => x.id === id);
  const cobro = c.vivos.find((x) => x.id === id) ?? presupuesto;
  const r = cobro ? resumenCobro(cobro, hoy) : null;
  const total = cobro ? cobro.plazos.reduce((n, p) => n + p.importe, 0) : 0;
  const [abierto, setAbierto] = useState<string | null>(null);

  return (
    <section className="tarjeta web-bloque bloque-cobro">
      <header className="web-bloque-cabecera">
        <h2>Cobro</h2>
        {cobro ? (
          <button className="boton boton-suave boton-pequeno" onClick={() => ir(`/cobros/${cobro.id}`)}>
            <Icono nombre="euro" tam={16} /> Ver en Cobros
          </button>
        ) : (
          <button className="boton boton-suave boton-pequeno" onClick={onPonerPrecio}>
            <Icono nombre="mas" tam={16} /> Poner precio
          </button>
        )}
      </header>
      {!cobro || !r ? (
        <p className="tenue pequeno">Sin precio. Pónselo para saber lo que falta por cobrar y cuándo.</p>
      ) : (
        <div className="bloque-cobro-cuerpo">
          <div className="bloque-cobro-cifras">
            <b>{formatoEuros(total)}</b>
            <span className="tenue">{cobro.plazos.length === 1 ? 'en un pago' : `en ${cobro.plazos.length} plazos`}</span>
          </div>
          <TiraPlazos cobro={cobro} hoy={hoy} presupuesto={!!presupuesto} onAbrir={(p) => setAbierto(p.id)} />
          {presupuesto ? (
            <p className="tenue pequeno">Presupuesto: cuenta cuando el proyecto pase a «En curso».</p>
          ) : (
            <>
              <p className="bloque-cobro-estado pequeno">
                <span className="ok-texto">{formatoEuros(r.cobrado)} cobrado</span>
                {r.retrasado > 0 ? (
                  <span className="peligro-texto">{formatoEuros(r.retrasado)} con retraso</span>
                ) : r.pendiente > 0 ? (
                  <span>Faltan {formatoEuros(r.pendiente)}</span>
                ) : (
                  <span className="ok-texto">
                    <Icono nombre="check" tam={14} /> Todo cobrado
                  </span>
                )}
              </p>
              {r.proximo && (
                <p className="tenue pequeno">
                  Siguiente: {formatoEuros(pendienteDe(r.proximo))} · {r.proximo.alEntregar ? 'al entregar · ' : ''}
                  {r.proximo.fecha === hoy ? 'hoy' : diaConMes(r.proximo.fecha).toLowerCase()}
                </p>
              )}
            </>
          )}
        </div>
      )}
      {abierto && cobro && <HojaPlazo cobroId={cobro.id} plazoId={abierto} presupuesto={!!presupuesto} onCerrar={() => setAbierto(null)} />}
    </section>
  );
}

/** Lo que debe un cliente, con enlace a sus cobros. */
export function BloqueCobrosCliente({ parte, clienteId }: { parte: ParteCliente; clienteId: Id }) {
  const c = useCobros();
  const ir = useIr();
  const clave = useClaveCobros(parte, clienteId);
  const hoy = hoyISO();
  const suyos = useMemo(() => c.vivos.filter((x) => c.claveDe(x) === clave), [c, clave]);
  if (!clave) return null;
  const resumenes = suyos.map((x) => resumenCobro(x, hoy));
  const pendiente = resumenes.reduce((n, r) => n + r.pendiente, 0);
  const retrasado = resumenes.reduce((n, r) => n + r.retrasado, 0);
  const presupuestos = c.presupuestos.filter((x) => c.claveDe(x) === clave).length;

  return (
    <section className="tarjeta web-bloque bloque-cobro">
      <header className="web-bloque-cabecera">
        <h2>Cobros</h2>
        <button className="boton boton-suave boton-pequeno" onClick={() => ir(`/cobros/clientes/${clave}`)}>
          <Icono nombre="euro" tam={16} /> Ver sus cobros
        </button>
      </header>
      {suyos.length === 0 ? (
        <p className="tenue pequeno">
          Nada que cobrar{presupuestos ? ` (${presupuestos === 1 ? '1 presupuesto sin aceptar' : `${presupuestos} presupuestos sin aceptar`})` : ''}.
        </p>
      ) : (
        <p className="bloque-cobro-estado">
          {retrasado > 0 ? (
            <span className="peligro-texto">
              <b>{formatoEuros(retrasado)}</b> con retraso
            </span>
          ) : null}
          {pendiente > 0 ? (
            <span>
              <b>{formatoEuros(pendiente)}</b> por cobrar
            </span>
          ) : (
            <span className="ok-texto">
              <Icono nombre="check" tam={14} /> Al día
            </span>
          )}
        </p>
      )}
      <RachaMeses cobros={suyos} hoy={hoy} />
    </section>
  );
}

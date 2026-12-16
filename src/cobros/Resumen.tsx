import { useMemo, useState } from 'react';
import type { Mes } from '../modelo/tipos';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { SelectorZona } from '../componentes/SelectorZona';
import { Vacio } from '../componentes/comunes';
import { Cifra } from '../componentes/Resumenes';
import { descargar } from '../exportar/descargar';
import { fechaLarga, hoyISO, mesActual, mesDeFecha, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import {
  cobradoDe,
  estadoPlazo,
  estaCobrado,
  eurosCortos,
  formatoEuros,
  pendienteDe,
  porMeses,
  todosLosPlazos,
  totales,
  type ItemPlazo,
} from '../logica/cobros';
import { useCobros, useRevisarCuotas } from './EstadoCobros';
import { BarraCobro, GraficoCobros, useMarcarPlazo } from './comunes';
import { csvCobros } from './exportar';
import { HojaPlazo } from './HojaPlazo';
import { NuevoCobro } from './NuevoCobro';
import { BaldosaPlazo, PildoraPago } from './visual';

/** Cuántos meses se ven en el gráfico: los 6 anteriores, este y los 5 siguientes. */
const ATRAS = 6;
const ADELANTE = 5;

type Filtro = 'todo' | 'falta' | 'cobrado' | 'sin-factura';
const FILTROS: [Filtro, string][] = [
  ['todo', 'Todo'],
  ['falta', 'Por cobrar'],
  ['cobrado', 'Cobrado'],
  ['sin-factura', 'Sin factura'],
];

/** Orden de las fichas de un mes: lo que falta (lo retrasado primero), lo cobrado y lo que no se cobra. */
const ORDEN = { retrasado: 0, hoy: 1, pendiente: 2, cobrado: 3, nada: 4 } as const;

/**
 * Cobros: lo que nos deben, lo que va con retraso y, mes a mes, lo que toca
 * cobrar y lo que ha llegado. El gráfico es también para elegir el mes.
 */
export function PantallaCobros() {
  const { datos } = useDatos();
  const ir = useIr();
  const c = useCobros();
  const revisarCuotas = useRevisarCuotas();
  const marcar = useMarcarPlazo();
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState<{ cobroId: string; plazoId: string } | null>(null);
  const hoy = hoyISO();
  const mes = mesActual();
  const [elegido, setElegido] = usePorSesion<Mes>('cobros:mes', mes);
  const [filtro, setFiltro] = usePorSesion<Filtro>('cobros:mes:filtro', 'todo');

  const t = useMemo(() => totales(c.vivos, hoy), [c.vivos, hoy]);
  const meses = useMemo(() => porMeses(c.vivos, sumarMeses(mes, -ATRAS), sumarMeses(mes, ADELANTE)), [c.vivos, mes]);
  const horizonte = elegido > mes ? elegido : mes;
  const items = useMemo(() => todosLosPlazos(c.vivos, horizonte), [c.vivos, horizonte]);
  const retrasados = items.filter((i) => !estaCobrado(i.plazo) && i.plazo.fecha < hoy);
  const [delElegido] = useMemo(() => porMeses(c.vivos, elegido, elegido), [c.vivos, elegido]);
  const delMes = items.filter((i) => mesDeFecha(i.plazo.fecha) === elegido);
  const visibles = delMes
    .filter((i) =>
      filtro === 'falta'
        ? !estaCobrado(i.plazo)
        : filtro === 'cobrado'
          ? cobradoDe(i.plazo) > 0
          : filtro === 'sin-factura'
            ? !i.plazo.facturado && i.plazo.importe > 0
            : true,
    )
    .sort((a, b) => ORDEN[estadoPlazo(a.plazo, hoy)] - ORDEN[estadoPlazo(b.plazo, hoy)] || a.plazo.fecha.localeCompare(b.plazo.fecha));
  // Los últimos pagos que han llegado, del más nuevo al más viejo.
  const ultimos = useMemo(
    () =>
      todosLosPlazos(c.vivos, mes)
        .flatMap((i) => i.plazo.pagos.map((pago, n) => ({ i, pago, n })))
        .sort((a, b) => b.pago.fecha.localeCompare(a.pago.fecha))
        .slice(0, 6),
    [c.vivos, mes],
  );

  const baldosa = (i: ItemPlazo) => (
    <BaldosaPlazo
      key={`${i.cobro.id}-${i.plazo.id}`}
      item={i}
      cliente={c.clienteDe(i.cobro)}
      concepto={c.concepto(i.cobro)}
      hoy={hoy}
      onMarcar={() => marcar(i.cobro.id, i.plazo.id)}
      onAbrir={() => setAbierto({ cobroId: i.cobro.id, plazoId: i.plazo.id })}
    />
  );

  const verMes = (m: Mes) => {
    setElegido(m);
    document.getElementById('cobros-mes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const previsto = delElegido?.previsto ?? 0;
  const falta = delElegido?.pendiente ?? 0;
  const retrasoMes = delMes.filter((i) => i.plazo.fecha < hoy).reduce((n, i) => n + pendienteDe(i.plazo), 0);
  const sinNada = datos.cobros.length === 0;

  return (
    <div className="pantalla pantalla-cobros">
      <header className="cabecera cabecera-inicio">
        <Atras />
        <div className="hoy-titulo">
          <h1>Cobros</h1>
          <span className="tenue">{fechaLarga(hoy)}</span>
        </div>
        <SelectorZona className="solo-movil" />
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setNuevo(true)}>
            <Icono nombre="mas" /> <span className="texto-boton">Nuevo cobro</span>
          </button>
          <Menu
            opciones={[
              {
                texto: 'Exportar para la gestoría (CSV)',
                icono: 'descargar',
                alPulsar: () => descargar(`﻿${csvCobros(c)}`, `cobros-${hoy}.csv`, 'text/csv;charset=utf-8'),
              },
            ]}
          />
        </div>
      </header>

      {c.porRevisar.length > 0 && (
        <div className="aviso-revisar" role="status">
          <Icono nombre="alerta" tam={18} />
          <span>
            <b>
              {c.porRevisar.length === 1
                ? `La cuota de ${c.porRevisar[0].cliente.nombreComercial} está por revisar`
                : `${c.porRevisar.length} cuotas de redes por revisar`}
            </b>{' '}
            Ha cambiado el precio de un plan, el plan de un cliente o se ha archivado.
          </span>
          <button className="boton boton-pequeno" onClick={() => revisarCuotas()}>
            Revisar
          </button>
        </div>
      )}

      {sinNada ? (
        <Vacio titulo="Aún no hay nada que cobrar" icono="planes">
          <p className="tenue">
            Ponle precio a los planes (Redes → Planes) y cada cliente tendrá su cuota mensual. En Web, ponle precio a los proyectos y a los packs de
            horas. Para cualquier otra cosa, añade un cobro.
          </p>
          <div className="vacio-botones">
            <button className="boton boton-primario" onClick={() => setNuevo(true)}>
              <Icono nombre="mas" /> Nuevo cobro
            </button>
            <button className="boton" onClick={() => ir('/planes')}>
              Ir a Planes
            </button>
          </div>
        </Vacio>
      ) : (
        <>
          <div className="cifras-web cifras-cobros">
            <Cifra icono="euro" valor={eurosCortos(t.porCobrar)} texto="por cobrar" tono="marca" onPulsar={() => ir('/cobros/clientes')} />
            <Cifra
              icono="alerta"
              valor={eurosCortos(t.retrasado)}
              texto={t.retrasado ? 'con retraso' : 'nada con retraso'}
              tono={t.retrasado ? 'peligro' : 'ok'}
              onPulsar={() => document.getElementById(retrasados.length ? 'cobros-retrasados' : 'cobros-mes')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
            <Cifra icono="check" valor={eurosCortos(t.cobradoMes)} texto={`cobrado de ${nombreMes(mes, false)}`} tono="ok" onPulsar={() => verMes(mes)} />
            <Cifra icono="calendario" valor={eurosCortos(t.faltaMes)} texto={`falta en ${nombreMes(mes, false)}`} tono="azul" onPulsar={() => verMes(mes)} />
          </div>

          {retrasados.length > 0 && (
            <section id="cobros-retrasados" className="seccion-baldosas">
              <h2 className="titulo-baldosas peligro-texto">
                <Icono nombre="alerta" tam={18} /> Con retraso <span className="hoy-cuenta">{formatoEuros(retrasados.reduce((n, i) => n + pendienteDe(i.plazo), 0))}</span>
              </h2>
              <div className="rejilla-baldosas">{retrasados.map(baldosa)}</div>
            </section>
          )}

          <section className="tarjeta tarjeta-grafico-cobros">
            <header className="grafico-cobros-cabecera">
              <h2>Mes a mes</h2>
              <span className="leyenda-cobros">
                <span className="leyenda-cobrado">Cobrado</span>
                <span className="leyenda-falta">Por cobrar</span>
                <span className="leyenda-retraso">Sin cobrar</span>
              </span>
            </header>
            <GraficoCobros meses={meses} elegido={elegido} onElegir={verMes} />
            <p className="tenue pequeno grafico-cobros-pista">Toca un mes para ver qué toca cobrar.</p>
          </section>

          <section id="cobros-mes" className="seccion-baldosas panel-mes-cobros">
            <header className="panel-mes-cabecera">
              <div className="panel-mes-titulo">
                <button className="boton-icono" onClick={() => setElegido(sumarMeses(elegido, -1))} aria-label="Mes anterior">
                  <Icono nombre="izq" />
                </button>
                <h2>
                  {nombreMesCapital(elegido)}
                  {elegido === mes && <span className="panel-mes-este">este mes</span>}
                </h2>
                <button className="boton-icono" onClick={() => setElegido(sumarMeses(elegido, 1))} aria-label="Mes siguiente">
                  <Icono nombre="der" />
                </button>
                {elegido !== mes && (
                  <button className="boton boton-suave boton-pequeno" onClick={() => setElegido(mes)}>
                    Hoy
                  </button>
                )}
              </div>
              <div className="panel-mes-cifras">
                <span>
                  <b>{formatoEuros(previsto)}</b>
                  <span className="tenue">a cobrar</span>
                </span>
                <span className="ok-texto">
                  <b>{formatoEuros(previsto - falta)}</b>
                  <span className="tenue">cobrado</span>
                </span>
                <span className={retrasoMes ? 'peligro-texto' : ''}>
                  <b>{formatoEuros(falta)}</b>
                  <span className="tenue">falta</span>
                </span>
              </div>
              <BarraCobro resumen={{ cobrado: previsto - falta, total: previsto, retrasado: retrasoMes }} />
            </header>

            {delMes.length > 0 && (
              <div className="chips-filtro" role="radiogroup" aria-label="Qué ver">
                {FILTROS.map(([f, texto]) => (
                  <button key={f} role="radio" aria-checked={filtro === f} className={`chip-filtro ${filtro === f ? 'activo' : ''}`} onClick={() => setFiltro(f)}>
                    {texto}
                  </button>
                ))}
              </div>
            )}

            {visibles.length > 0 ? (
              <div className="rejilla-baldosas">{visibles.map(baldosa)}</div>
            ) : (
              <p className="tenue centrado panel-mes-vacio">
                {delMes.length === 0 ? `En ${nombreMes(elegido, false)} no toca cobrar nada.` : 'Nada con este filtro.'}
              </p>
            )}
          </section>

          {ultimos.length > 0 && (
            <section className="seccion-baldosas">
              <h2 className="titulo-baldosas">Lo último que ha llegado</h2>
              <div className="rejilla-pildoras">
                {ultimos.map(({ i, pago, n }) => (
                  <PildoraPago key={`${i.cobro.id}-${i.plazo.id}-${n}`} pago={pago} cliente={c.clienteDe(i.cobro)} concepto={c.concepto(i.cobro)} onAbrir={() => ir(`/cobros/${i.cobro.id}`)} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {nuevo && <NuevoCobro onCerrar={() => setNuevo(false)} onCreado={(id) => ir(`/cobros/${id}`)} />}
      {abierto && <HojaPlazo cobroId={abierto.cobroId} plazoId={abierto.plazoId} conEnlace onCerrar={() => setAbierto(null)} />}
    </div>
  );
}

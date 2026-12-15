import { useMemo, useState } from 'react';
import { Atras, useIr } from '../estado/Navegacion';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { SelectorZona } from '../componentes/SelectorZona';
import { Vacio } from '../componentes/comunes';
import { Cifra, Seccion } from '../componentes/Resumenes';
import { descargar } from '../exportar/descargar';
import { fechaLarga, hoyISO, mesActual, nombreMes, sumarMeses } from '../logica/fechas';
import { estaCobrado, eurosCortos, formatoEuros, pendienteDe, porMeses, todosLosPlazos, totales, type ItemPlazo } from '../logica/cobros';
import { useCobros, useRevisarCuotas } from './EstadoCobros';
import { FilaPagoLlegado, FilaPlazo, GraficoCobros, useMarcarPlazo } from './comunes';
import { FormularioCobro } from './Formularios';
import { csvCobros } from './exportar';

/** Cuántos meses se ven en el gráfico: los 6 anteriores, este y los 5 siguientes. */
const ATRAS = 6;
const ADELANTE = 5;

/** Cobros: lo que nos deben, lo que va con retraso, lo de este mes y lo que viene. */
export function PantallaCobros() {
  const { datos } = useDatos();
  const ir = useIr();
  const c = useCobros();
  const revisarCuotas = useRevisarCuotas();
  const marcar = useMarcarPlazo();
  const [nuevo, setNuevo] = useState(false);
  const hoy = hoyISO();
  const mes = mesActual();
  const siguiente = sumarMeses(mes, 1);

  const t = useMemo(() => totales(c.vivos, hoy), [c.vivos, hoy]);
  const meses = useMemo(() => porMeses(c.vivos, sumarMeses(mes, -ATRAS), sumarMeses(mes, ADELANTE)), [c.vivos, mes]);
  const items = useMemo(() => todosLosPlazos(c.vivos, siguiente), [c.vivos, siguiente]);
  const retrasados = items.filter((i) => !estaCobrado(i.plazo) && i.plazo.fecha < hoy);
  const esteMes = items.filter((i) => !estaCobrado(i.plazo) && i.plazo.fecha >= hoy && i.plazo.fecha.startsWith(mes));
  const mesQueViene = items.filter((i) => !estaCobrado(i.plazo) && i.plazo.fecha.startsWith(siguiente));
  // Los últimos pagos que han llegado, del más nuevo al más viejo.
  const ultimos = useMemo(
    () =>
      todosLosPlazos(c.vivos, mes)
        .flatMap((i) => i.plazo.pagos.map((pago, n) => ({ i, pago, n })))
        .sort((a, b) => b.pago.fecha.localeCompare(a.pago.fecha))
        .slice(0, 5),
    [c.vivos, mes],
  );
  const suma = (xs: ItemPlazo[]) => xs.reduce((n, i) => n + pendienteDe(i.plazo), 0);
  const cuenta = (xs: ItemPlazo[]) => (xs.length ? formatoEuros(suma(xs)) : 0);

  const fila = (i: ItemPlazo) => (
    <FilaPlazo
      key={`${i.cobro.id}-${i.plazo.id}`}
      item={i}
      cliente={c.clienteDe(i.cobro)}
      concepto={c.concepto(i.cobro)}
      hoy={hoy}
      onMarcar={() => marcar(i.cobro.id, i.plazo.id)}
      onAbrir={() => ir(`/cobros/${i.cobro.id}`)}
    />
  );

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
              onPulsar={() => document.getElementById('cobros-retrasados')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
            <Cifra icono="check" valor={eurosCortos(t.cobradoMes)} texto={`cobrado en ${nombreMes(mes, false)}`} tono="ok" onPulsar={() => ir('/cobros/meses', mes)} />
            <Cifra icono="calendario" valor={eurosCortos(t.faltaMes)} texto={`falta en ${nombreMes(mes, false)}`} tono="azul" onPulsar={() => ir('/cobros/meses', mes)} />
          </div>

          <section className="tarjeta tarjeta-grafico-cobros">
            <header className="grafico-cobros-cabecera">
              <h2>Mes a mes</h2>
              <span className="leyenda-cobros">
                <span className="leyenda-cobrado">Cobrado</span>
                <span className="leyenda-falta">Por cobrar</span>
                <span className="leyenda-retraso">Sin cobrar</span>
              </span>
            </header>
            <GraficoCobros meses={meses} onElegir={(m) => ir('/cobros/meses', m)} />
          </section>

          <div id="cobros-retrasados" className="cobros-secciones">
            <Seccion titulo="Con retraso" cuenta={cuenta(retrasados)} clase="hoy-retrasado">
              {retrasados.map(fila)}
            </Seccion>
            <Seccion titulo={`Lo que queda de ${nombreMes(mes, false)}`} cuenta={cuenta(esteMes)}>
              {esteMes.map(fila)}
            </Seccion>
            <Seccion titulo={`En ${nombreMes(siguiente, false)}`} cuenta={cuenta(mesQueViene)}>
              {mesQueViene.map(fila)}
            </Seccion>
            <Seccion titulo="Lo último que ha llegado" cuenta={ultimos.length}>
              {ultimos.map(({ i, pago, n }) => (
                <FilaPagoLlegado
                  key={`${i.cobro.id}-${i.plazo.id}-${n}`}
                  item={i}
                  pago={pago}
                  cliente={c.clienteDe(i.cobro)}
                  concepto={c.concepto(i.cobro)}
                  onAbrir={() => ir(`/cobros/${i.cobro.id}`)}
                />
              ))}
            </Seccion>
          </div>
        </>
      )}

      {nuevo && <FormularioCobro onCerrar={() => setNuevo(false)} onCreado={(id) => ir(`/cobros/${id}`)} />}
    </div>
  );
}

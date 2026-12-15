import { useMemo } from 'react';
import { Atras, useIr, usePorSesion } from '../estado/Navegacion';
import { useTrabajo } from '../estado/Trabajo';
import { SelectorMes } from '../componentes/comunes';
import { hoyISO, mesDeFecha, nombreMes } from '../logica/fechas';
import { cobradoDe, estaCobrado, formatoEuros, pendienteDe, porMeses, todosLosPlazos, type ItemPlazo } from '../logica/cobros';
import { useCobros } from './EstadoCobros';
import { BarraCobro, FilaPagoLlegado, FilaPlazo, useMarcarPlazo } from './comunes';

type Filtro = 'todo' | 'falta' | 'cobrado' | 'sin-factura';
const FILTROS: [Filtro, string][] = [
  ['todo', 'Todo'],
  ['falta', 'Por cobrar'],
  ['cobrado', 'Cobrado'],
  ['sin-factura', 'Sin factura'],
];

/** Un mes: lo que vence, lo que ya ha llegado y lo que falta. */
export function PantallaMesesCobros() {
  const { mes, setMes } = useTrabajo();
  const ir = useIr();
  const c = useCobros();
  const marcar = useMarcarPlazo();
  const [filtro, setFiltro] = usePorSesion<Filtro>('cobros:meses:filtro', 'todo');
  const hoy = hoyISO();

  const [resumen] = useMemo(() => porMeses(c.vivos, mes, mes), [c.vivos, mes]);
  const delMes = useMemo(() => todosLosPlazos(c.vivos, mes).filter((i) => mesDeFecha(i.plazo.fecha) === mes), [c.vivos, mes]);
  // Lo que ha llegado este mes, sea del plazo que sea.
  const pagos = useMemo(
    () =>
      todosLosPlazos(c.vivos, mes)
        .flatMap((i) => i.plazo.pagos.filter((p) => mesDeFecha(p.fecha) === mes).map((pago, n) => ({ i, pago, n })))
        .sort((a, b) => b.pago.fecha.localeCompare(a.pago.fecha)),
    [c.vivos, mes],
  );

  const visibles = delMes
    .filter((i) =>
      filtro === 'falta' ? !estaCobrado(i.plazo) : filtro === 'cobrado' ? cobradoDe(i.plazo) > 0 : filtro === 'sin-factura' ? !i.plazo.facturado : true,
    )
    // Primero lo que falta (lo retrasado arriba), luego lo cobrado.
    .sort((a, b) => Number(estaCobrado(a.plazo)) - Number(estaCobrado(b.plazo)) || a.plazo.fecha.localeCompare(b.plazo.fecha));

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

  const previsto = resumen?.previsto ?? 0;
  const pendiente = resumen?.pendiente ?? 0;
  const cobradoPrevisto = previsto - pendiente;

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Meses</h1>
        <SelectorMes mes={mes} onCambiar={setMes} />
      </header>

      <section className="tarjeta resumen-mes-cobros">
        <div className="resumen-mes-cifras">
          <span>
            <b>{formatoEuros(previsto)}</b>
            <span className="tenue">previsto</span>
          </span>
          <span className="ok-texto">
            <b>{formatoEuros(resumen?.cobrado ?? 0)}</b>
            <span className="tenue">ha llegado</span>
          </span>
          <span className={pendiente && mes <= mesDeFecha(hoy) ? 'peligro-texto' : ''}>
            <b>{formatoEuros(pendiente)}</b>
            <span className="tenue">falta</span>
          </span>
        </div>
        <BarraCobro
          resumen={{ cobrado: cobradoPrevisto, total: previsto, retrasado: delMes.filter((i) => i.plazo.fecha < hoy).reduce((n, i) => n + pendienteDe(i.plazo), 0) }}
        />
        {previsto === 0 && <p className="tenue pequeno">En {nombreMes(mes)} no vence nada.</p>}
      </section>

      <div className="chips-filtro filtro-cobros" role="radiogroup" aria-label="Qué ver">
        {FILTROS.map(([f, texto]) => (
          <button key={f} role="radio" aria-checked={filtro === f} className={`chip-filtro ${filtro === f ? 'activo' : ''}`} onClick={() => setFiltro(f)}>
            {texto}
          </button>
        ))}
      </div>

      <section className="hoy-seccion">
        <h2>
          Vence en {nombreMes(mes, false)} <span className="hoy-cuenta">{visibles.length || 'Nada'}</span>
        </h2>
        {visibles.length > 0 && <div className="hoy-lista">{visibles.map(fila)}</div>}
      </section>

      <section className="hoy-seccion">
        <h2>
          Ha llegado en {nombreMes(mes, false)} <span className="hoy-cuenta">{pagos.length ? formatoEuros(resumen?.cobrado ?? 0) : 'Nada'}</span>
        </h2>
        {pagos.length > 0 && (
          <ul className="lista-pagos">
            {pagos.map(({ i, pago, n }) => (
              <li key={`${i.cobro.id}-${i.plazo.id}-${n}`}>
                <FilaPagoLlegado item={i} pago={pago} cliente={c.clienteDe(i.cobro)} concepto={c.concepto(i.cobro)} onAbrir={() => ir(`/cobros/${i.cobro.id}`)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import { useMemo, useState } from 'react';
import type { Mes, MetodoPago, Pago } from '../modelo/tipos';
import { METODOS_PAGO } from '../modelo/tipos';
import { Atras } from '../estado/Navegacion';
import { Icono } from '../componentes/Icono';
import { SelectorZona } from '../componentes/SelectorZona';
import { Vacio } from '../componentes/comunes';
import { Cifra } from '../componentes/Resumenes';
import { hoyISO, mesActual, mesDeFecha, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { normalizar } from '../logica/util';
import { eurosCortos, formatoEuros, mesDeCuota, todosLosPlazos, type ItemPlazo, type MesCobros } from '../logica/cobros';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { colorCliente, ETIQUETA_METODO, GraficoCobros, mesCorto } from './comunes';
import { HojaPlazo } from './HojaPlazo';
import { plazoCorto } from './visual';
import { clavePago, ivaDePagos } from '../logica/cuentaIva';
import { TarjetaCuentas, useCuentaIva } from './CuentaIva';

/** Un pago que ha llegado, con el plazo y el cobro de los que es. */
interface PagoLlegado {
  item: ItemPlazo;
  pago: Pago;
  /** Su posición entre los pagos del plazo (para la clave). */
  n: number;
  presupuesto: boolean;
  /** La parte del pago que es IVA. */
  iva: number;
}

type FiltroMetodo = MetodoPago | 'todos' | 'sin';

/**
 * Pagos: todo lo que ha llegado, del más nuevo al más viejo, por meses. Es
 * el dinero que ha entrado (por la fecha del pago); en Resumen, cada mes
 * dice en cambio si lo que tocaba cobrar está cobrado.
 */
export function PantallaPagos() {
  const c = useCobros();
  const hoy = hoyISO();
  const mes = mesActual();
  const anio = hoy.slice(0, 4);
  const [busca, setBusca] = useState('');
  const [metodo, setMetodo] = useState<FiltroMetodo>('todos');
  const [abierto, setAbierto] = useState<{ cobroId: string; plazoId: string; presupuesto: boolean } | null>(null);
  const cuenta = useCuentaIva();

  const todos = useMemo(() => {
    const res: PagoLlegado[] = [];
    for (const [lista, presupuesto] of [
      [c.vivos, false],
      [c.presupuestos, true],
    ] as const) {
      // Hasta el último mes con algo pagado (los adelantos de cuotas también cuentan).
      const ultimo = lista
        .flatMap((x) => x.plazos.filter((p) => p.pagos.length > 0).map((p) => mesDeCuota(p.id) ?? mesDeFecha(p.fecha)))
        .reduce((a, b) => (b > a ? b : a), mes);
      for (const item of todosLosPlazos(lista, ultimo)) {
        const ivas = ivaDePagos(item.plazo);
        item.plazo.pagos.forEach((pago, n) => res.push({ item, pago, n, presupuesto, iva: ivas[n] }));
      }
    }
    return res.sort((a, b) => b.pago.fecha.localeCompare(a.pago.fecha));
  }, [c.vivos, c.presupuestos, mes]);

  const q = normalizar(busca.trim());
  const visibles = todos.filter((x) => {
    if (metodo === 'sin' ? x.pago.metodo !== null : metodo !== 'todos' && x.pago.metodo !== metodo) return false;
    if (!q) return true;
    const cliente = c.clienteDe(x.item.cobro)?.nombre ?? '';
    return normalizar(`${cliente} ${c.concepto(x.item.cobro)}`).includes(q);
  });

  // Por meses, del más nuevo al más viejo.
  const grupos = useMemo(() => {
    const res: { mes: Mes; pagos: PagoLlegado[]; total: number; iva: number }[] = [];
    for (const x of visibles) {
      const m = mesDeFecha(x.pago.fecha);
      const g = res.at(-1);
      if (g && g.mes === m) {
        g.pagos.push(x);
        g.total += x.pago.importe;
        g.iva += x.iva;
      } else res.push({ mes: m, pagos: [x], total: x.pago.importe, iva: x.iva });
    }
    return res;
  }, [visibles]);

  // Lo que ha llegado cada mes, el último año.
  const grafico: MesCobros[] = useMemo(() => {
    const meses = new Map<Mes, MesCobros>();
    for (let m = sumarMeses(mes, -11); m <= mes; m = sumarMeses(m, 1)) meses.set(m, { mes: m, cobrado: 0, pendiente: 0, previsto: 0 });
    for (const x of visibles) {
      const m = meses.get(mesDeFecha(x.pago.fecha));
      if (m) m.cobrado += x.pago.importe;
    }
    return [...meses.values()];
  }, [visibles, mes]);

  const delMes = todos.filter((x) => mesDeFecha(x.pago.fecha) === mes);
  const esteMes = delMes.reduce((n, x) => n + x.pago.importe, 0);
  const ivaEsteMes = delMes.reduce((n, x) => n + x.iva, 0);
  const esteAnio = todos.filter((x) => x.pago.fecha.startsWith(anio)).reduce((n, x) => n + x.pago.importe, 0);
  const metodosUsados = METODOS_PAGO.filter((m) => todos.some((x) => x.pago.metodo === m));
  const haySinMetodo = todos.some((x) => x.pago.metodo === null);

  const irAlMes = (m: Mes) => document.getElementById(`pagos-${m}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="pantalla pantalla-pagos">
      <header className="cabecera cabecera-inicio">
        <Atras />
        <div className="hoy-titulo">
          <h1>Pagos</h1>
          <span className="tenue">Todo lo que ha llegado, por fecha</span>
        </div>
        <SelectorZona className="solo-movil" />
      </header>

      {todos.length === 0 ? (
        <Vacio titulo="Aún no ha llegado ningún pago" icono="euro">
          <p className="tenue">Cuando marquéis una cuota o un plazo como cobrado, el pago saldrá aquí, con su fecha.</p>
        </Vacio>
      ) : (
        <>
          <div className="cifras-web cifras-cobros cifras-pagos">
            <Cifra icono="check" valor={eurosCortos(esteMes)} texto={`ha llegado en ${nombreMes(mes, false)}`} tono="ok" onPulsar={() => irAlMes(mes)} />
            <Cifra icono="calendario" valor={eurosCortos(esteAnio)} texto={`en ${anio}`} tono="azul" onPulsar={() => irAlMes(mes)} />
          </div>

          <TarjetaCuentas mes={mes} total={esteMes} iva={ivaEsteMes} />

          <section className="tarjeta tarjeta-grafico-cobros">
            <header className="grafico-cobros-cabecera">
              <h2>Lo que ha llegado cada mes</h2>
            </header>
            <GraficoCobros meses={grafico} onElegir={irAlMes} />
            <p className="tenue pequeno grafico-cobros-pista">
              <Icono nombre="check" tam={14} /> Cada pago cuenta el día que llegó el dinero. Toca un mes para ver sus pagos.
            </p>
          </section>

          <div className="barra-herramientas barra-pagos">
            <div className="buscador">
              <Icono nombre="buscar" tam={18} />
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente o concepto" aria-label="Buscar cliente o concepto" />
            </div>
            {(metodosUsados.length > 1 || (metodosUsados.length > 0 && haySinMetodo)) && (
              <div className="chips-filtro" role="radiogroup" aria-label="Cómo se pagó">
                {(
                  [['todos', 'Todos'], ...metodosUsados.map((m) => [m, ETIQUETA_METODO[m]]), ...(haySinMetodo ? [['sin', 'Sin apuntar']] : [])] as [FiltroMetodo, string][]
                ).map(([m, texto]) => (
                  <button key={m} role="radio" aria-checked={metodo === m} className={`chip-filtro ${metodo === m ? 'activo' : ''}`} onClick={() => setMetodo(m)}>
                    {texto}
                  </button>
                ))}
              </div>
            )}
          </div>

          {grupos.length === 0 && <p className="tenue centrado">Ningún pago con esta búsqueda.</p>}

          {grupos.map((g) => (
            <section key={g.mes} id={`pagos-${g.mes}`} className="grupo-pagos">
              <header className="grupo-pagos-cabecera">
                <h2>{nombreMesCapital(g.mes)}</h2>
                <span className="grupo-pagos-total">
                  <b>{formatoEuros(g.total)}</b>
                  <span className="tenue">
                    {g.pagos.length === 1 ? '1 pago' : `${g.pagos.length} pagos`}
                    {g.iva > 0 && ` · ${formatoEuros(g.iva)} de IVA`}
                  </span>
                </span>
              </header>
              <ul className="tarjeta lista-pagos-llegados">
                {g.pagos.map((x) => {
                  const cliente = c.clienteDe(x.item.cobro);
                  const enCuenta = x.iva > 0 ? cuenta.porClave.get(clavePago(x.item.cobro.id, x.item.plazo.id, x.n)) : undefined;
                  const ivaPasado = !!enCuenta && enCuenta.pasado >= enCuenta.iva;
                  return (
                    <li key={`${x.item.cobro.id}-${x.item.plazo.id}-${x.n}`}>
                      <button
                        className="pago-llegado"
                        style={colorCliente(cliente)}
                        onClick={() => setAbierto({ cobroId: x.item.cobro.id, plazoId: x.item.plazo.id, presupuesto: x.presupuesto })}
                      >
                        <span className="pago-llegado-dia">
                          <b>{x.pago.fecha.slice(8, 10).replace(/^0/, '')}</b>
                          <span>{diaConMes(x.pago.fecha).split(' ')[0]}</span>
                        </span>
                        <Monograma cliente={cliente} tam={40} />
                        <span className="pago-llegado-textos">
                          <b>{cliente?.nombre ?? 'Cliente borrado'}</b>
                          <span className="tenue">
                            {c.concepto(x.item.cobro)} · {plazoCorto(x.item)}
                            {!x.item.cobro.mensual && mesDeFecha(x.item.plazo.fecha) !== mesDeFecha(x.pago.fecha) && `, de ${mesCorto(mesDeFecha(x.item.plazo.fecha))}`}
                          </span>
                        </span>
                        <span className="pago-llegado-importe">
                          <b>+{formatoEuros(x.pago.importe)}</b>
                          {x.iva > 0 && (
                            <span className={`pago-iva ${ivaPasado ? 'pago-iva-pasado' : ''}`} title={ivaPasado ? 'Su IVA ya está en la cuenta del IVA' : 'Su IVA aún no está en la cuenta del IVA'}>
                              {ivaPasado ? <Icono nombre="check" tam={12} /> : <i className="linea-iva-punto linea-iva-punto-iva" />}
                              {formatoEuros(x.iva)} IVA
                            </span>
                          )}
                          {x.pago.metodo && <span className="tenue">{ETIQUETA_METODO[x.pago.metodo]}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}

      {abierto && <HojaPlazo cobroId={abierto.cobroId} plazoId={abierto.plazoId} presupuesto={abierto.presupuesto} conEnlace onCerrar={() => setAbierto(null)} />}
    </div>
  );
}

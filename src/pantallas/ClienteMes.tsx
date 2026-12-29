import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Atras, useIr } from '../estado/Navegacion';
import { useClaveCobros } from '../cobros/Bloques';
import { useCambiarPlan } from '../cobros/EstadoCobros';
import type { Cliente, Mes } from '../modelo/tipos';
import { useDatos, useMesesListos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useAccionesMes } from '../estado/useAccionesMes';
import { BarraProgreso, Campo, CargandoMes, SelectorMes, TextoAuto, Vacio, resumenPlan } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Modal } from '../componentes/Modal';
import { TablaMes, useTablaCompacta } from '../componentes/TablaMes';
import { GuionesMes } from '../componentes/GuionesMes';
import { VistaCalendario } from '../componentes/VistaCalendario';
import { MenuExportar } from '../componentes/MenuExportar';
import { FormularioCliente } from './Clientes';
import { ExtrasCliente, ResumenExtrasCorto, useExtrasCliente } from './Extras';
import { enCuadricula, mesDeFecha, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { cantidadesDelMes, generarMes, inicioGenerar } from '../logica/piezas';

type Pestana = 'tabla' | 'calendario' | 'guiones' | 'extras';

/**
 * El mes de un cliente: sustituye al "MENSUAL DICIEMBRE" de Google Docs.
 * Tres vistas de las mismas piezas: tabla (como el doc), calendario y guiones;
 * y aparte, el contenido extra que se le ha hecho (para cobrárselo).
 */
export function PantallaClienteMes() {
  const { id } = useParams();
  const { datos, acciones } = useDatos();
  const { mes, setMes } = useTrabajo();
  const { generar, rehacer, vaciar } = useAccionesMes();
  const [params, setParams] = useSearchParams();
  const pestana = (params.get('vista') as Pestana) || 'tabla';
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [copiando, setCopiando] = useState(false);
  const [verNotas, setVerNotas] = useState(false);
  const [compacta, setCompacta] = useTablaCompacta();
  // También el mes siguiente, por sus primeros días en el calendario.
  const listo = useMesesListos(mes, sumarMeses(mes, 1));
  const ir = useIr();
  const claveCobros = useClaveCobros('redes', id ?? '');
  const cambiarPlan = useCambiarPlan();
  const { resumen: extras } = useExtrasCliente(id ?? '');
  const extrasPendientes = extras.nPorCobrar + extras.nSinPrecio;

  // La raya de la pestaña elegida se desliza hasta la nueva (con transform: lo
  // mueve la tarjeta gráfica). La primera vez se coloca sin animar.
  const pestanasRef = useRef<HTMLDivElement>(null);
  const rayaRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const caja = pestanasRef.current;
    const raya = rayaRef.current;
    if (!caja || !raya) return;
    const colocar = () => {
      const activa = caja.querySelector<HTMLElement>('[role="tab"].activo');
      if (activa) raya.style.transform = `translateX(${activa.offsetLeft}px) scaleX(${activa.offsetWidth})`;
    };
    colocar();
    const animar = requestAnimationFrame(() => raya.setAttribute('data-lista', ''));
    const ro = new ResizeObserver(colocar);
    ro.observe(caja);
    return () => {
      cancelAnimationFrame(animar);
      ro.disconnect();
    };
  }, [pestana, listo]);

  const cliente = datos.clientes.find((c) => c.id === id);
  const piezas = useMemo(() => datos.piezas.filter((p) => p.clienteId === id && p.mes === mes), [datos.piezas, id, mes]);
  const eventos = useMemo(
    () => datos.eventos.filter((e) => e.clienteId === id && mesDeFecha(e.fecha) === mes),
    [datos.eventos, id, mes],
  );
  // Lo de los meses vecinos que cae en los días «de fuera» del calendario.
  const vecinos = useMemo(() => {
    const enVista = enCuadricula(mes);
    return {
      piezas: datos.piezas.filter((p) => p.clienteId === id && p.mes !== mes && enVista(p.fecha)),
      eventos: datos.eventos.filter((e) => e.clienteId === id && mesDeFecha(e.fecha) !== mes && enVista(e.fecha)),
    };
  }, [datos.piezas, datos.eventos, id, mes]);
  if (!cliente) return <Navigate to="/clientes" replace />;

  const plan = datos.planes.find((p) => p.id === cliente.planId);
  const infoMes = datos.meses.find((m) => m.clienteId === cliente.id && m.mes === mes);
  const previsto = plan ? Object.values(cantidadesDelMes(plan, mes)).reduce((a, b) => a + b, 0) : 0;
  // Lo que crearía «Generar» (en el mes en curso, solo de hoy en adelante).
  const desde = inicioGenerar(mes);
  const faltan = plan ? generarMes(cliente.id, plan, mes, piezas, 'completar', null, desde).crear.length : 0;
  const cambiarPestana = (p: Pestana) => setParams({ vista: p }, { replace: true });

  return (
    <div className="pantalla" style={{ '--color-cliente': cliente.color } as CSSProperties}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa="/clientes" />
        <div className="cabecera-cliente-nombre">
          <h1>
            <span className="punto-cliente" /> {cliente.nombreComercial}
          </h1>
          <span className="tenue pequeno">
            {plan ? `${plan.nombre} · ${resumenPlan(plan)}` : 'Sin plan'}
            {!cliente.activo && ' · Archivado'}
          </span>
        </div>
        <SelectorMes mes={mes} onCambiar={setMes} />
        <div className="cabecera-acciones">
          <MenuExportar
            piezas={piezas}
            eventos={eventos}
            nombre={`${cliente.nombreComercial}-${mes}`}
            alPdf={async () => {
              const { generarPdfMes } = await import('../exportar/pdfMes');
              return generarPdfMes({ cliente, mes, piezas, eventos, ajustes: datos.ajustes });
            }}
          />
          <Menu
            opciones={[
              { texto: 'Editar cliente', icono: 'editar', alPulsar: () => setEditando(cliente) },
              { texto: 'Plan y cuota', icono: 'planes', alPulsar: () => cambiarPlan(cliente.id) },
              ...(claveCobros ? [{ texto: 'Ver sus cobros', icono: 'euro' as const, alPulsar: () => ir(`/cobros/clientes/${claveCobros}`) }] : []),
              { texto: 'Copiar este mes a…', icono: 'copiar', alPulsar: () => setCopiando(true) },
              { texto: 'Rehacer desde el plan', icono: 'planes', alPulsar: () => rehacer(cliente, mes) },
              { texto: 'Vaciar el mes', icono: 'papelera', peligro: true, alPulsar: () => vaciar(cliente, mes) },
            ]}
          />
        </div>
      </header>

      {!listo ? (
        <CargandoMes />
      ) : (
        <>
      <section className="panel-mes">
        <div className="panel-mes-progreso">
          <span className="campo-etiqueta">
            Progreso · {piezas.length} piezas{plan ? ` (plan: ${previsto})` : ''}
          </span>
          <BarraProgreso piezas={piezas} compacta />
        </div>
        <div className="panel-mes-acciones">
          {faltan > 0 && (piezas.length > 0 || pestana === 'calendario') && (
            <button className="boton boton-primario" onClick={() => generar(cliente, mes)}>
              <Icono nombre="mas" /> {piezas.length === 0 ? 'Generar mes' : 'Completar según plan'}
            </button>
          )}
          <button className={`boton ${infoMes?.notas ? 'boton-suave' : ''}`} onClick={() => setVerNotas((v) => !v)}>
            <Icono nombre="editar" tam={18} /> Notas del mes
          </button>
          {pestana !== 'extras' && <ResumenExtrasCorto clienteId={cliente.id} onClick={() => cambiarPestana('extras')} />}
        </div>
        {verNotas && (
          <TextoAuto
            className="notas-mes"
            autoFocus
            value={infoMes?.notas ?? ''}
            placeholder="Campañas, ideas, información pendiente del cliente…"
            onChange={(e) => acciones.guardarNotasMes(cliente.id, mes, e.target.value)}
          />
        )}
        {!verNotas && infoMes?.notas && <p className="notas-mes-vista" onClick={() => setVerNotas(true)}>{infoMes.notas}</p>}
        {cliente.notas && <p className="notas-cliente tenue pequeno">📌 {cliente.notas}</p>}
      </section>

      <div ref={pestanasRef} className="pestanas con-raya" role="tablist">
        <span ref={rayaRef} className="pestanas-raya" aria-hidden="true" />
        {(
          [
            ['tabla', 'Tabla', 'lista'],
            ['calendario', 'Calendario', 'calendario'],
            ['guiones', 'Guiones', 'guion'],
            ['extras', 'Extras', 'estrella'],
          ] as const
        ).map(([valor, texto, icono]) => (
          <button
            key={valor}
            role="tab"
            aria-selected={pestana === valor}
            className={pestana === valor ? 'activo' : ''}
            onClick={() => cambiarPestana(valor)}
          >
            <Icono nombre={icono} tam={18} /> {texto}
            {valor === 'extras' && extrasPendientes > 0 && <span className="contador-pestana">{extrasPendientes}</span>}
          </button>
        ))}
        {pestana === 'tabla' && piezas.length > 0 && (
          <button
            className="pestanas-extra boton-icono"
            onClick={() => setCompacta(!compacta)}
            aria-label={compacta ? 'Ver en tarjetas' : 'Ver compacta'}
            title={compacta ? 'Ver en tarjetas' : 'Ver compacta'}
          >
            <Icono nombre={compacta ? 'cuadricula' : 'lista'} tam={18} />
          </button>
        )}
      </div>

      {pestana === 'extras' ? null : piezas.length === 0 && pestana !== 'calendario' ? (
        <Vacio titulo={`${nombreMesCapital(mes)} está vacío`}>
          {plan ? (
            <>
              <div className="fila-botones">
                {faltan > 0 && (
                  <button className="boton boton-primario" onClick={() => generar(cliente, mes)}>
                    <Icono nombre="mas" /> Generar {faltan} piezas{desde ? ' desde hoy' : ''}
                  </button>
                )}
                <button className="boton" onClick={() => setCopiando(true)}>
                  <Icono nombre="copiar" /> Copiar de otro mes
                </button>
              </div>
            </>
          ) : (
            <button className="boton boton-primario" onClick={() => cambiarPlan(cliente.id)}>
              <Icono nombre="planes" /> Asignar plan
            </button>
          )}
        </Vacio>
      ) : null}
      {pestana === 'extras' ? (
        <ExtrasCliente cliente={cliente} mes={mes} />
      ) : piezas.length === 0 && pestana !== 'calendario' ? (
        <TablaMes piezas={[]} clienteId={cliente.id} mes={mes} />
      ) : pestana === 'tabla' ? (
        <TablaMes piezas={piezas} clienteId={cliente.id} mes={mes} compacta={compacta} />
      ) : pestana === 'calendario' ? (
        <VistaCalendario mes={mes} piezas={piezas} eventos={eventos} vecinos={vecinos} clienteFijo={cliente.id} />
      ) : (
        <GuionesMes piezas={piezas} />
      )}

        </>
      )}

      <FormularioCliente cliente={editando} onCerrar={() => setEditando(null)} />
      {copiando && <CopiarMes cliente={cliente} origen={mes} onCerrar={() => setCopiando(false)} />}
    </div>
  );
}

function CopiarMes({ cliente, origen, onCerrar }: { cliente: Cliente; origen: Mes; onCerrar: () => void }) {
  const { datos } = useDatos();
  const { copiar } = useAccionesMes();
  const { setMes } = useTrabajo();
  const tienePiezas = datos.piezas.some((p) => p.clienteId === cliente.id && p.mes === origen);
  // Si el mes actual está vacío, lo normal es copiar DEL mes anterior A este.
  const [desde, setDesde] = useState<Mes>(tienePiezas ? origen : sumarMeses(origen, -1));
  const [hasta, setHasta] = useState<Mes>(tienePiezas ? sumarMeses(origen, 1) : origen);
  const [reemplazar, setReemplazar] = useState(false);
  const listos = useMesesListos(desde, hasta);
  const nDesde = datos.piezas.filter((p) => p.clienteId === cliente.id && p.mes === desde).length;
  const nHasta = datos.piezas.filter((p) => p.clienteId === cliente.id && p.mes === hasta).length;

  async function aceptar() {
    if (await copiar(cliente, desde, hasta, reemplazar)) {
      setMes(hasta);
      onCerrar();
    }
  }

  return (
    <Modal
      abierto
      titulo="Copiar planificación"
      onCerrar={onCerrar}
      ancho={480}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={aceptar} disabled={!listos || nDesde === 0 || desde === hasta}>
            Copiar {nDesde} piezas
          </button>
        </>
      }
    >
      <div className="formulario">
        <Campo etiqueta="Desde" ayuda={`${nDesde} piezas`}>
          <input type="month" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />
        </Campo>
        <Campo etiqueta="Hasta" ayuda={nHasta ? `Ya tiene ${nHasta} piezas` : 'Vacío'}>
          <input type="month" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} />
        </Campo>
        {nHasta > 0 && (
          <div className="campo campo-completo">
            <span className="campo-etiqueta">Las piezas que ya hay en el mes de destino</span>
            <div className="segmentado">
              <button className={!reemplazar ? 'activo' : ''} onClick={() => setReemplazar(false)}>
                Mantener y añadir
              </button>
              <button className={reemplazar ? 'activo' : ''} onClick={() => setReemplazar(true)}>
                Reemplazar
              </button>
            </div>
          </div>
        )}
        <p className="tenue pequeno campo-completo">
          Los estados y avisos empiezan de cero.
        </p>
      </div>
    </Modal>
  );
}

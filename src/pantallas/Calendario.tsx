import { useMemo, useState } from 'react';
import { Atras, usePorSesion } from '../estado/Navegacion';
import { useClientesPorId, useDatos, useMesesListos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { CargandoMes, BarraProgreso, SelectorMes } from '../componentes/comunes';
import { PrimerosPasos } from '../componentes/PrimerosPasos';
import { BarraFiltros, Leyenda } from '../componentes/BarraFiltros';
import { Icono } from '../componentes/Icono';
import { VistaCalendario } from '../componentes/VistaCalendario';
import { Anadir } from '../componentes/AltaRapida';
import { MenuExportar } from '../componentes/MenuExportar';
import { filtrarPiezas, FILTROS_VACIOS, hayFiltros, type Filtros } from '../logica/piezas';
import { enCuadricula, mesDeFecha, nombreMes, sumarMeses } from '../logica/fechas';

/**
 * Calendario general: todos los clientes en un solo sitio (lo que antes
 * estaba en Google Calendar), con filtros y vista de lista.
 */
export function PantallaCalendario() {
  const { datos } = useDatos();
  const { mes, setMes } = useTrabajo();
  const clientes = useClientesPorId();
  const [guardados, setFiltros] = usePorSesion<Filtros>('calendario:filtros', FILTROS_VACIOS);
  const [vista, setVista] = usePorSesion<'calendario' | 'lista'>('calendario:vista', 'calendario');
  const [anadir, setAnadir] = useState(false);

  const activos = useMemo(
    () => datos.clientes.filter((c) => c.activo).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es')),
    [datos.clientes],
  );
  const idsActivos = useMemo(() => new Set(activos.map((c) => c.id)), [activos]);
  // Un cliente archivado o borrado deja de filtrar.
  const filtros = useMemo(
    () => ({ ...guardados, clientes: guardados.clientes.filter((id) => idsActivos.has(id)) }),
    [guardados, idsActivos],
  );

  // Lo del mes y lo de los días de los meses vecinos que se ven en la cuadrícula.
  const enVista = useMemo(() => enCuadricula(mes), [mes]);
  const todas = useMemo(
    () =>
      filtrarPiezas(
        datos.piezas.filter((p) => (p.mes === mes || enVista(p.fecha)) && idsActivos.has(p.clienteId)),
        filtros,
        (id) => clientes.get(id)?.nombreComercial ?? '',
      ),
    [datos.piezas, mes, enVista, idsActivos, filtros, clientes],
  );
  // Las tareas (grabaciones…) se ocultan si se filtra por tipo o estado de pieza.
  const todosEventos = useMemo(() => {
    if (filtros.tipos.length || filtros.estados.length) return [];
    return datos.eventos.filter(
      (e) =>
        (mesDeFecha(e.fecha) === mes || enVista(e.fecha)) &&
        (!e.clienteId || idsActivos.has(e.clienteId)) &&
        (!filtros.clientes.length || (e.clienteId && filtros.clientes.includes(e.clienteId))) &&
        (!filtros.texto || e.titulo.toLowerCase().includes(filtros.texto.toLowerCase())),
    );
  }, [datos.eventos, mes, enVista, idsActivos, filtros]);
  const piezas = useMemo(() => todas.filter((p) => p.mes === mes), [todas, mes]);
  const eventos = useMemo(() => todosEventos.filter((e) => mesDeFecha(e.fecha) === mes), [todosEventos, mes]);
  const vecinos = useMemo(
    () => ({ piezas: todas.filter((p) => p.mes !== mes), eventos: todosEventos.filter((e) => mesDeFecha(e.fecha) !== mes) }),
    [todas, todosEventos, mes],
  );

  // También el mes siguiente, por sus primeros días.
  const listo = useMesesListos(mes, sumarMeses(mes, 1));

  if (activos.length === 0) return <PrimerosPasos titulo="Calendario" />;

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Calendario</h1>
        <SelectorMes mes={mes} onCambiar={setMes} />
        <div className="cabecera-acciones">
          <MenuExportar piezas={piezas} eventos={eventos} nombre={`saó-${mes}`} />
          <button className="boton boton-primario" onClick={() => setAnadir(true)}>
            <Icono nombre="mas" /> <span className="texto-boton">Añadir</span>
          </button>
        </div>
      </header>

      <BarraFiltros
        filtros={filtros}
        onCambiar={setFiltros}
        clientes={activos}
        extra={
          <div className="segmentado empujar-derecha">
            <button className={vista === 'calendario' ? 'activo' : ''} onClick={() => setVista('calendario')} aria-label="Vista calendario">
              <Icono nombre="cuadricula" tam={18} />
              <span className="solo-ancho">Calendario</span>
            </button>
            <button className={vista === 'lista' ? 'activo' : ''} onClick={() => setVista('lista')} aria-label="Vista lista">
              <Icono nombre="lista" tam={18} />
              <span className="solo-ancho">Lista</span>
            </button>
          </div>
        }
      />

      <div className="resumen-mes">
        <div className="resumen-mes-progreso">
          <span className="campo-etiqueta">
            {hayFiltros(filtros) ? 'Progreso (filtrado)' : `Progreso de ${nombreMes(mes, false)}`}
          </span>
          <BarraProgreso piezas={piezas} compacta />
        </div>
        <Leyenda />
      </div>

      {listo ? <VistaCalendario mes={mes} piezas={piezas} eventos={eventos} vecinos={vecinos} vista={vista} /> : <CargandoMes />}

      {anadir && <Anadir mesInicial={mes} onCerrar={() => setAnadir(false)} />}
    </div>
  );
}

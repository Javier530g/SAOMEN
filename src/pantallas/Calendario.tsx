import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClientesPorId, useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { BarraProgreso, SelectorMes, Vacio } from '../componentes/comunes';
import { BarraFiltros, Leyenda } from '../componentes/BarraFiltros';
import { Icono } from '../componentes/Icono';
import { VistaCalendario } from '../componentes/VistaCalendario';
import { AltaRapida } from '../componentes/AltaRapida';
import { MenuExportar } from '../componentes/MenuExportar';
import { filtrarPiezas, FILTROS_VACIOS, hayFiltros, type Filtros } from '../logica/piezas';
import { hoyISO, mesDeFecha, nombreMes } from '../logica/fechas';
import { datosDemo } from '../datos/demo';

/**
 * Calendario general: todos los clientes en un solo sitio (lo que antes
 * estaba en Google Calendar), con filtros y vista de lista.
 */
export function PantallaCalendario() {
  const { datos, acciones } = useDatos();
  const { mes, setMes } = useTrabajo();
  const clientes = useClientesPorId();
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [vista, setVista] = useState<'calendario' | 'lista'>('calendario');
  const [anadir, setAnadir] = useState(false);

  const activos = useMemo(
    () => datos.clientes.filter((c) => c.activo).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es')),
    [datos.clientes],
  );
  const idsActivos = useMemo(() => new Set(activos.map((c) => c.id)), [activos]);

  const piezas = useMemo(
    () =>
      filtrarPiezas(
        datos.piezas.filter((p) => p.mes === mes && idsActivos.has(p.clienteId)),
        filtros,
        (id) => clientes.get(id)?.nombreComercial ?? '',
      ),
    [datos.piezas, mes, idsActivos, filtros, clientes],
  );
  // Las tareas (grabaciones…) se ocultan si se filtra por tipo o estado de pieza.
  const eventos = useMemo(() => {
    if (filtros.tipos.length || filtros.estados.length || filtros.soloAvisos) return [];
    return datos.eventos.filter(
      (e) =>
        mesDeFecha(e.fecha) === mes &&
        (!e.clienteId || idsActivos.has(e.clienteId)) &&
        (!filtros.clientes.length || (e.clienteId && filtros.clientes.includes(e.clienteId))) &&
        (!filtros.texto || e.titulo.toLowerCase().includes(filtros.texto.toLowerCase())),
    );
  }, [datos.eventos, mes, idsActivos, filtros]);

  if (activos.length === 0) {
    return (
      <div className="pantalla">
        <header className="cabecera">
          <h1>Calendario</h1>
        </header>
        <Vacio titulo="Empieza creando tus clientes">
          <p>Cada cliente tiene su color y su plan. Después genera su mes y aparecerá aquí.</p>
          <div className="fila-botones">
            <Link to="/clientes" className="boton boton-primario">
              <Icono nombre="clientes" /> Ir a clientes
            </Link>
            <button className="boton" onClick={() => acciones.reemplazarTodo(datosDemo(mes))}>
              Probar con datos de ejemplo
            </button>
          </div>
          <p className="tenue pequeno">Los datos de ejemplo se pueden borrar después en Ajustes.</p>
        </Vacio>
      </div>
    );
  }

  return (
    <div className="pantalla">
      <header className="cabecera">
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

      <VistaCalendario mes={mes} piezas={piezas} eventos={eventos} vista={vista} />

      {anadir && (
        <AltaRapida
          fecha={mesDeFecha(hoyISO()) === mes ? hoyISO() : `${mes}-01`}
          onCerrar={() => setAnadir(false)}
        />
      )}
    </div>
  );
}

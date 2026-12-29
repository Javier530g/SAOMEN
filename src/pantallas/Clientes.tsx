import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Atras, CON_ATRAS, useIr, usePorSesion } from '../estado/Navegacion';
import type { Cliente } from '../modelo/tipos';
import { COLORES_CLIENTE } from '../modelo/catalogo';
import { useDatos, useMesesListos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { useAccionesMes } from '../estado/useAccionesMes';
import { BarraProgreso, Campo, CargandoMes, SelectorMes, Vacio, resumenPlan } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { nombreMes } from '../logica/fechas';
import { ahora, normalizar, nuevoId } from '../logica/util';
import { conTecladoFisico } from '../componentes/useMedia';
import { CampoResponsable } from '../componentes/Equipo';
import { AltaCliente } from '../componentes/AltaCliente';
import { useCambiarPlan, useRevisarCuotas } from '../cobros/EstadoCobros';
import { ResumenExtrasCorto } from './Extras';
import { cobradoDe, formatoEuros } from '../logica/cobros';

export function PantallaClientes() {
  const { datos, acciones, datosCompletos } = useDatos();
  const { mes, setMes } = useTrabajo();
  const { generar } = useAccionesMes();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const ir = useIr();
  const revisarCuotas = useRevisarCuotas();
  const cambiarPlan = useCambiarPlan();
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [alta, setAlta] = useState<Cliente | null>(null);
  const [verArchivados, setVerArchivados] = usePorSesion('clientes:archivados', false);
  const [busqueda, setBusqueda] = usePorSesion('clientes:busqueda', '');
  const listo = useMesesListos(mes);

  const archivados = datos.clientes.filter((c) => !c.activo).length;
  const lista = useMemo(() => {
    const q = normalizar(busqueda);
    return datos.clientes
      .filter((c) => c.activo !== verArchivados)
      .filter((c) => !q || normalizar(`${c.nombreComercial} ${c.sector}`).includes(q))
      .sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es'));
  }, [datos.clientes, verArchivados, busqueda]);

  const nuevo = (): Cliente => ({
    id: nuevoId(),
    nombreComercial: '',
    sector: '',
    color: COLORES_CLIENTE[datos.clientes.length % COLORES_CLIENTE.length],
    planId: datos.planes[0]?.id ?? null,
    responsable: null,
    activo: true,
    notas: '',
    creadoEn: ahora(),
  });

  async function eliminar(c: Cliente) {
    const todo = await datosCompletos();
    const n = todo.piezas.filter((p) => p.clienteId === c.id).length;
    const t = todo.eventos.filter((e) => e.clienteId === c.id).length;
    const cobros = datos.cobros.filter((x) => x.parte === 'redes' && x.clienteId === c.id);
    const cobrado = cobros.reduce((n, x) => n + x.plazos.reduce((m, p) => m + cobradoDe(p), 0), 0);
    const ok = await confirmar({
      titulo: `¿Eliminar ${c.nombreComercial}?`,
      mensaje: (
        <>
          Se borrarán el cliente, <b>sus {n} piezas</b>
          {t > 0 && (
            <>
              , <b>{t === 1 ? 'su grabación o tarea' : `sus ${t} grabaciones y tareas`}</b>
            </>
          )}
          {cobros.length > 0 && (
            <>
              , <b>sus cobros</b>
              {cobrado > 0 && <> (con {formatoEuros(cobrado)} cobrados apuntados)</>}
            </>
          )}{' '}
          y las notas de todos los meses. Esta acción no se puede deshacer.
          <br />
          Si solo quieres ocultarlo, usa <b>Archivar</b>.
        </>
      ),
      aceptar: 'Eliminar definitivamente',
      peligro: true,
    });
    if (ok) {
      acciones.eliminarCliente(c.id);
      aviso(`${c.nombreComercial} eliminado`);
    }
  }

  function archivar(c: Cliente) {
    acciones.guardarCliente({ ...c, activo: !c.activo });
    // Si pagaba cuota (o vuelve), se pregunta qué hacer con ella.
    revisarCuotas([c.id]);
    aviso(c.activo ? `${c.nombreComercial} archivado` : `${c.nombreComercial} reactivado`, 'ok', () => {
      acciones.guardarCliente(c);
      revisarCuotas([c.id]);
    });
  }

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Clientes</h1>
        <SelectorMes mes={mes} onCambiar={setMes} />
      </header>

      {/* «Nuevo cliente» en la misma línea que el buscador (sin clientes, ya sale en el centro) */}
      {datos.clientes.length > 0 && (
        <div className="barra-herramientas barra-clientes">
          <div className="buscador">
            <Icono nombre="buscar" tam={18} />
            <input
              type="search"
              placeholder="Buscar cliente"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <button className="boton boton-primario" onClick={() => setEditando(nuevo())}>
            <Icono nombre="mas" /> Nuevo cliente
          </button>
          {(archivados > 0 || verArchivados) && (
            <div className="segmentado">
              <button className={!verArchivados ? 'activo' : ''} onClick={() => setVerArchivados(false)}>
                Activos
              </button>
              <button className={verArchivados ? 'activo' : ''} onClick={() => setVerArchivados(true)}>
                Archivados ({archivados})
              </button>
            </div>
          )}
        </div>
      )}

      {datos.clientes.length === 0 ? (
        <Vacio titulo="Sin clientes todavía" icono="clientes">
          <button className="boton boton-primario" onClick={() => setEditando(nuevo())}>
            <Icono nombre="mas" /> Nuevo cliente
          </button>
        </Vacio>
      ) : !listo ? (
        <CargandoMes />
      ) : lista.length === 0 ? (
        <p className="tenue centrado">No hay clientes {verArchivados ? 'archivados' : 'activos'} que coincidan.</p>
      ) : (
        <div className="rejilla-tarjetas">
          {lista.map((c) => {
            const piezas = datos.piezas.filter((p) => p.clienteId === c.id && p.mes === mes);
            const plan = datos.planes.find((p) => p.id === c.planId);
            return (
              <article
                key={c.id}
                className="tarjeta tarjeta-cliente"
                style={{ '--color-cliente': c.color } as React.CSSProperties}
                onClick={() => ir(`/clientes/${c.id}`)}
              >
                <div className="tarjeta-cliente-cabecera">
                  <span className="punto-cliente" />
                  <div className="tarjeta-cliente-nombre">
                    <h2>{c.nombreComercial}</h2>
                    <span className="tenue">
                      {[c.sector, plan?.nombre ?? 'Sin plan'].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <Menu
                    opciones={[
                      { texto: 'Editar', icono: 'editar', alPulsar: () => setEditando(c) },
                      { texto: 'Plan y cuota', icono: 'planes', alPulsar: () => cambiarPlan(c.id) },
                      { texto: c.activo ? 'Archivar' : 'Reactivar', icono: 'archivo', alPulsar: () => archivar(c) },
                      { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: () => eliminar(c) },
                    ]}
                  />
                </div>
                <ResumenExtrasCorto clienteId={c.id} />
                {piezas.length > 0 ? (
                  <BarraProgreso piezas={piezas} compacta />
                ) : (
                  <button
                    className="boton boton-suave boton-bloque"
                    onClick={(e) => {
                      e.stopPropagation();
                      generar(c, mes);
                    }}
                    disabled={!plan}
                  >
                    <Icono nombre="mas" /> Generar {nombreMes(mes, false)}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      <FormularioCliente cliente={editando} onCerrar={() => setEditando(null)} onCreado={setAlta} />
      {alta && (
        <AltaCliente
          cliente={alta}
          onTerminar={() => {
            setAlta(null);
            // Al acabar el alta, se pregunta qué paga cada mes (si su plan tiene precio).
            revisarCuotas([alta.id]);
          }}
        />
      )}
    </div>
  );
}

export function FormularioCliente({
  cliente,
  onCerrar,
  onCreado,
}: {
  cliente: Cliente | null;
  onCerrar: () => void;
  /** Al crear uno nuevo (para seguir con el alta guiada). */
  onCreado?: (c: Cliente) => void;
}) {
  const { datos, acciones } = useDatos();
  const revisarCuotas = useRevisarCuotas();
  const [c, setC] = useState<Cliente | null>(cliente);
  const [previo, setPrevio] = useState(cliente);
  if (cliente !== previo) {
    setPrevio(cliente);
    setC(cliente);
  }
  if (!c) return null;
  const esNuevo = !datos.clientes.some((x) => x.id === c.id);
  const plan = datos.planes.find((p) => p.id === c.planId);
  const set = (cambios: Partial<Cliente>) => setC({ ...c, ...cambios });

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!c || !c.nombreComercial.trim()) return;
    const guardado = { ...c, nombreComercial: c.nombreComercial.trim() };
    acciones.guardarCliente(guardado);
    // Si cambia algo de lo que paga (el plan, archivarlo…), se pregunta. Al crearlo, al acabar el alta.
    if (!esNuevo) revisarCuotas([guardado.id]);
    onCerrar();
    if (esNuevo) onCreado?.(guardado);
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nuevo cliente' : `Editar ${cliente?.nombreComercial}`}
      onCerrar={onCerrar}
      ancho={560}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" form="form-cliente" type="submit" disabled={!c.nombreComercial.trim()}>
            {esNuevo ? 'Crear cliente' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="form-cliente" className="formulario" onSubmit={guardar}>
        <Campo etiqueta="Nombre comercial *">
          <input
            autoFocus={conTecladoFisico()}
            value={c.nombreComercial}
            onChange={(e) => set({ nombreComercial: e.target.value })}
            placeholder="Joyería Mabel"
            required
          />
        </Campo>
        <Campo etiqueta="Sector">
          <input value={c.sector} onChange={(e) => set({ sector: e.target.value })} placeholder="Joyería, hostelería…" />
        </Campo>
        <Campo etiqueta="Color en el calendario" ancho="completo">
          <div className="selector-color">
            {COLORES_CLIENTE.map((col) => (
              <button
                key={col}
                type="button"
                className={`muestra-color ${c.color === col ? 'activo' : ''}`}
                style={{ background: col }}
                onClick={() => set({ color: col })}
                aria-label={`Color ${col}`}
              />
            ))}
            <input type="color" value={c.color} onChange={(e) => set({ color: e.target.value })} aria-label="Otro color" />
          </div>
        </Campo>
        <Campo
          etiqueta="Plan contratado"
          ancho="completo"
          ayuda={
            [plan ? `Incluye: ${resumenPlan(plan)}.` : '', !esNuevo && cliente && c.planId !== cliente.planId ? 'Al guardar, os preguntará qué paga cada mes con el plan nuevo.' : '']
              .filter(Boolean)
              .join(' ') || undefined
          }
        >
          <select value={c.planId ?? ''} onChange={(e) => set({ planId: e.target.value || null })}>
            <option value="">Sin plan</option>
            {datos.planes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} — {resumenPlan(p)}
              </option>
            ))}
          </select>
        </Campo>
        <CampoResponsable etiqueta="Lo lleva" valor={c.responsable} onCambiar={(responsable) => set({ responsable })} />
        <Campo etiqueta="Notas generales" ancho="completo">
          <textarea
            rows={3}
            value={c.notas}
            onChange={(e) => set({ notas: e.target.value })}
            placeholder="Tono, estilo, cosas a tener en cuenta…"
          />
        </Campo>
        {!esNuevo && (
          <label className="interruptor campo-completo">
            <input type="checkbox" checked={c.activo} onChange={(e) => set({ activo: e.target.checked })} />
            <span>Cliente activo</span>
          </label>
        )}
        <p className="nota-privacidad campo-completo">
          No guardes teléfonos, emails, DNI, direcciones ni datos bancarios.
        </p>
      </form>
    </Modal>
  );
}

export function EnlaceCliente({ cliente }: { cliente: Cliente }) {
  return (
    <Link to={`/clientes/${cliente.id}`} state={CON_ATRAS} className="enlace-cliente" style={{ '--color-cliente': cliente.color } as React.CSSProperties}>
      <span className="punto-cliente" />
      {cliente.nombreComercial}
    </Link>
  );
}

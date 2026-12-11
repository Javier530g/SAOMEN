import { useMemo } from 'react';
import { Atras, usePorSesion } from '../estado/Navegacion';
import type { RegistroTiempo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Icono } from '../componentes/Icono';
import { SelectorMes } from '../componentes/comunes';
import { Inicial } from '../componentes/Equipo';
import { useAviso } from '../componentes/Avisos';
import { fechaLarga, nombreMes } from '../logica/fechas';
import { formatoMinutos, suma } from '../logica/web';
import { generarCsvTiempo } from '../exportar/csv';
import { descargar, nombreArchivo } from '../exportar/descargar';
import { useWeb } from './EstadoWeb';
import { colorDe, FilaTiempo, useClientesWebPorId, useMiembrosPorId, useProyectosPorId } from './comunesWeb';

/** Todo el tiempo apuntado de un mes: por cliente, por persona y día a día. */
export function PantallaTiempo() {
  const { datos } = useDatos();
  const { mes, setMes } = useTrabajo();
  const { apuntar } = useWeb();
  const aviso = useAviso();
  const clientes = useClientesWebPorId();
  const proyectos = useProyectosPorId();
  const miembros = useMiembrosPorId();
  const packs = useMemo(() => new Map(datos.packs.map((k) => [k.id, k])), [datos.packs]);
  const [cliente, setCliente] = usePorSesion<string>('web:tiempo:cliente', '');
  const [persona, setPersona] = usePorSesion<string>('web:tiempo:persona', '');

  const delMes = useMemo(() => datos.tiempos.filter((t) => t.fecha.slice(0, 7) === mes), [datos.tiempos, mes]);
  const lista = useMemo(
    () =>
      delMes
        .filter((t) => (!cliente || t.clienteId === cliente) && (!persona || t.persona === persona))
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn)),
    [delMes, cliente, persona],
  );
  const porDia = useMemo(() => {
    const m = new Map<string, RegistroTiempo[]>();
    for (const t of lista) m.set(t.fecha, [...(m.get(t.fecha) ?? []), t]);
    return [...m];
  }, [lista]);
  const porCliente = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of lista) m.set(t.clienteId, (m.get(t.clienteId) ?? 0) + t.minutos);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [lista]);
  const maximo = porCliente[0]?.[1] ?? 0;
  const conTiempo = [...new Set(delMes.map((t) => t.clienteId))].map((id) => clientes.get(id)).filter((c) => !!c);
  const equipo = datos.ajustes.equipo;

  function exportar() {
    const csv = generarCsvTiempo(lista, {
      cliente: (id) => clientes.get(id)?.nombre ?? '',
      proyecto: (id) => (id ? (proyectos.get(id)?.nombre ?? '') : ''),
      pack: (id) => (id ? (packs.get(id)?.nombre ?? '') : ''),
      persona: (id) => (id ? (miembros.get(id)?.nombre ?? '') : ''),
    });
    const quien = cliente ? `-${clientes.get(cliente)?.nombre ?? ''}` : '';
    descargar(csv, `${nombreArchivo(`tiempo${quien}-${mes}`)}.csv`, 'text/csv;charset=utf-8');
    aviso('CSV descargado');
  }

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras alternativa="/web" />
        <h1>Tiempo</h1>
        <SelectorMes mes={mes} onCambiar={setMes} />
        <div className="cabecera-acciones">
          <button className="boton" onClick={exportar} disabled={lista.length === 0} title="Descargar en CSV (Excel)">
            <Icono nombre="descargar" /> <span className="texto-boton">CSV</span>
          </button>
          <button className="boton boton-primario" onClick={() => apuntar({ nuevo: cliente ? { clienteId: cliente } : {} })}>
            <Icono nombre="reloj" /> <span className="texto-boton">Apuntar tiempo</span>
          </button>
        </div>
      </header>

      <div className="barra-herramientas">
        <select className="filtro-cliente-web" value={cliente} onChange={(e) => setCliente(e.target.value)} aria-label="Cliente">
          <option value="">Todos los clientes</option>
          {conTiempo
            .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
        </select>
        {equipo.length > 0 && (
          <div className="chips-filtro" role="radiogroup" aria-label="Quién">
            <button role="radio" aria-checked={!persona} className={`chip-filtro ${!persona ? 'activo' : ''}`} onClick={() => setPersona('')}>
              Todos
            </button>
            {equipo.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={persona === m.id}
                className={`chip-filtro ${persona === m.id ? 'activo' : ''}`}
                onClick={() => setPersona(persona === m.id ? '' : m.id)}
              >
                <Inicial miembro={m} /> {m.nombre}
              </button>
            ))}
          </div>
        )}
      </div>

      {lista.length === 0 ? (
        <p className="tenue centrado">Nada apuntado en {nombreMes(mes, false)}{cliente || persona ? ' con estos filtros' : ''}.</p>
      ) : (
        <div className="tiempo-rejilla">
          <section className="tarjeta web-bloque tiempo-resumen">
            <div className="tiempo-total">
              <span className="campo-etiqueta">Total de {nombreMes(mes, false)}</span>
              <b>{formatoMinutos(suma(lista))}</b>
            </div>
            {porCliente.length > 1 &&
              porCliente.map(([id, min]) => (
                <div key={id} className="tiempo-cliente" style={colorDe(clientes.get(id))}>
                  <span className="tiempo-cliente-nombre">
                    <span className="punto-cliente" /> {clientes.get(id)?.nombre ?? 'Cliente borrado'}
                  </span>
                  <span className="tiempo-cliente-barra">
                    <span style={{ transform: `scaleX(${min / maximo})` }} />
                  </span>
                  <b>{formatoMinutos(min)}</b>
                </div>
              ))}
          </section>
          <div className="tiempo-dias">
            {porDia.map(([dia, ts]) => (
              <section key={dia} className="tiempo-dia">
                <h2>
                  {fechaLarga(dia)} <span className="hoy-cuenta">{formatoMinutos(suma(ts))}</span>
                </h2>
                <div className="lista-tiempos">
                  {ts.map((t) => (
                    <FilaTiempo
                      key={t.id}
                      registro={t}
                      cliente={clientes.get(t.clienteId)}
                      proyecto={t.proyectoId ? proyectos.get(t.proyectoId) : undefined}
                      pack={t.packId ? packs.get(t.packId) : undefined}
                      miembro={t.persona ? miembros.get(t.persona) : undefined}
                      mostrarFecha={false}
                      onAbrir={() => apuntar({ id: t.id })}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

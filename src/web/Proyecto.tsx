import { useMemo, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Atras } from '../estado/Navegacion';
import type { EstadoProyecto, FechaWeb, ProyectoWeb } from '../modelo/tipos';
import { ESTADOS_PROYECTO } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Icono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { EnlacesDelTexto, TextoConEnlaces } from '../componentes/Enlaces';
import { formatoMinutos, minutosDeHoras, ordenarFechas, suma } from '../logica/web';
import { useWeb } from './EstadoWeb';
import { BarraHoras, colorDe, diaConMes, EnlaceClienteWeb, FilaFecha, FilaTiempo, useMiembrosPorId } from './comunesWeb';
import { FormularioProyecto } from './Formularios';
import { ETIQUETA_ESTADO_PROYECTO, ETIQUETA_TIPO_PROYECTO, ICONO_PROYECTO } from './catalogoWeb';

/** Un proyecto: su estado, sus fechas, el tiempo dedicado y sus notas. */
export function PantallaProyecto() {
  const { id } = useParams();
  const { datos } = useDatos();
  const p = datos.proyectos.find((x) => x.id === id);
  if (!p) return <Navigate to="/web/proyectos" replace />;
  return <Proyecto key={p.id} proyecto={p} />;
}

function Proyecto({ proyecto: p }: { proyecto: ProyectoWeb }) {
  const { datos, acciones } = useDatos();
  const { abrirFecha, apuntar, crono, empezarCrono, pararCrono } = useWeb();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const miembros = useMiembrosPorId();
  const [editando, setEditando] = useState<ProyectoWeb | null>(null);
  const [verHechas, setVerHechas] = useState(false);
  const cliente = datos.clientesWeb.find((c) => c.id === p.clienteId);
  const packs = useMemo(() => new Map(datos.packs.map((k) => [k.id, k])), [datos.packs]);

  const fechas = useMemo(() => ordenarFechas(datos.fechasWeb.filter((f) => f.proyectoId === p.id)), [datos.fechasWeb, p.id]);
  const pendientes = fechas.filter((f) => !f.hecho);
  const hechas = fechas.filter((f) => f.hecho);
  const tiempos = useMemo(
    () =>
      datos.tiempos
        .filter((t) => t.proyectoId === p.id)
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn)),
    [datos.tiempos, p.id],
  );
  const usados = suma(tiempos);
  const cronoAqui = crono?.proyectoId === p.id;

  function cambiarEstado(estado: EstadoProyecto) {
    if (estado === p.estado) return;
    acciones.guardarWeb('proyectos', { ...p, estado });
    aviso(`${ETIQUETA_ESTADO_PROYECTO[estado]}`, 'ok', () => acciones.guardarWeb('proyectos', p));
  }

  async function eliminar() {
    const ok = await confirmar({
      titulo: `¿Eliminar ${p.nombre}?`,
      mensaje: (
        <>
          Se borrarán el proyecto y <b>{fechas.length === 1 ? 'su fecha' : `sus ${fechas.length} fechas`}</b>.
          {tiempos.length > 0 && <> El tiempo apuntado ({formatoMinutos(usados)}) se queda en el cliente, sin proyecto.</>} Esta acción no se
          puede deshacer.
        </>
      ),
      aceptar: 'Eliminar proyecto',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarProyecto(p.id);
    aviso(`${p.nombre} eliminado`);
  }

  const marcar = (f: FechaWeb) => acciones.guardarWeb('fechasWeb', { ...f, hecho: !f.hecho });
  const fila = (f: FechaWeb) => (
    <FilaFecha
      key={f.id}
      fecha={f}
      cliente={cliente}
      proyecto={p}
      mostrarCliente={false}
      miembro={f.responsable ? miembros.get(f.responsable) : undefined}
      dia={diaConMes(f.fecha)}
      onMarcar={() => marcar(f)}
      onAbrir={() => abrirFecha({ id: f.id })}
    />
  );

  return (
    <div className="pantalla" style={colorDe(cliente)}>
      <header className="cabecera cabecera-cliente">
        <Atras alternativa="/web/proyectos" />
        <div className="cabecera-cliente-nombre">
          <h1>
            <span className="cabecera-proyecto-icono">
              <Icono nombre={ICONO_PROYECTO[p.tipo]} tam={22} />
            </span>
            {p.nombre}
          </h1>
          <span className="tenue pequeno">
            {cliente && <EnlaceClienteWeb cliente={cliente} />}
            <span className="solo-ancho"> · {ETIQUETA_TIPO_PROYECTO[p.tipo]}</span>
          </span>
        </div>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => apuntar({ nuevo: { clienteId: p.clienteId, proyectoId: p.id } })}>
            <Icono nombre="reloj" /> <span className="texto-boton">Apuntar tiempo</span>
          </button>
          <Menu
            opciones={[
              { texto: 'Editar proyecto', icono: 'editar', alPulsar: () => setEditando(p) },
              { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: eliminar },
            ]}
          />
        </div>
      </header>

      <div className="chips-filtro estado-proyecto" role="radiogroup" aria-label="Estado del proyecto">
        {ESTADOS_PROYECTO.map((s) => (
          <button
            key={s}
            role="radio"
            aria-checked={p.estado === s}
            className={`chip-filtro ${p.estado === s ? 'activo' : ''} proyecto-${s}`}
            onClick={() => cambiarEstado(s)}
          >
            <span className="estado-proyecto-punto" />
            {ETIQUETA_ESTADO_PROYECTO[s]}
          </button>
        ))}
      </div>

      <div className="web-detalle">
        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Fechas</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => abrirFecha({ nueva: { clienteId: p.clienteId, proyectoId: p.id } })}>
              <Icono nombre="mas" tam={16} /> Añadir fecha
            </button>
          </header>
          {fechas.length === 0 ? (
            <p className="tenue pequeno">Sin fechas. Añade la entrega y las revisiones para verlas en el calendario.</p>
          ) : (
            <div className="hoy-lista">
              {pendientes.map(fila)}
              {hechas.length > 0 && (
                <button className="boton boton-suave boton-pequeno hoy-ver-mas" onClick={() => setVerHechas((v) => !v)}>
                  {verHechas ? 'Ocultar las hechas' : `Ver las hechas (${hechas.length})`}
                </button>
              )}
              {verHechas && hechas.map(fila)}
            </div>
          )}
        </section>

        <section className="tarjeta web-bloque">
          <header className="web-bloque-cabecera">
            <h2>Tiempo</h2>
            <div className="web-bloque-botones">
              <button
                className={`boton boton-pequeno ${cronoAqui ? 'boton-crono-activo' : 'boton-suave'}`}
                onClick={() => (cronoAqui ? pararCrono() : empezarCrono({ clienteId: p.clienteId, proyectoId: p.id }))}
                disabled={!!crono && !cronoAqui}
                title={crono && !cronoAqui ? 'Ya hay un cronómetro en marcha' : cronoAqui ? 'Parar y apuntar' : 'Empezar el cronómetro'}
              >
                <Icono nombre={cronoAqui ? 'parar' : 'cronometro'} tam={16} /> {cronoAqui ? 'Parar' : 'Cronómetro'}
              </button>
              <button className="boton boton-suave boton-pequeno" onClick={() => apuntar({ nuevo: { clienteId: p.clienteId, proyectoId: p.id } })}>
                <Icono nombre="mas" tam={16} /> Apuntar
              </button>
            </div>
          </header>
          <BarraHoras usados={usados} total={p.horasPrevistas === null ? null : minutosDeHoras(p.horasPrevistas)} />
          {tiempos.length === 0 ? (
            <p className="tenue pequeno">Aún no hay tiempo apuntado.</p>
          ) : (
            <div className="lista-tiempos">
              {tiempos.map((t) => (
                <FilaTiempo
                  key={t.id}
                  registro={t}
                  cliente={cliente}
                  pack={t.packId ? packs.get(t.packId) : undefined}
                  mostrarCliente={false}
                  miembro={t.persona ? miembros.get(t.persona) : undefined}
                  onAbrir={() => apuntar({ id: t.id })}
                />
              ))}
            </div>
          )}
        </section>

        <section className="tarjeta web-bloque web-bloque-ancho">
          <header className="web-bloque-cabecera">
            <h2>Notas y enlaces</h2>
            <button className="boton boton-suave boton-pequeno" onClick={() => setEditando(p)}>
              <Icono nombre="editar" tam={16} /> Editar
            </button>
          </header>
          {p.enlaces.trim() && <EnlacesDelTexto texto={p.enlaces} />}
          {p.notas.trim() ? (
            <p className="texto-notas">
              <TextoConEnlaces texto={p.notas} />
            </p>
          ) : (
            !p.enlaces.trim() && <p className="tenue pequeno">Sin notas. Apunta aquí qué incluye, qué falta del cliente…</p>
          )}
        </section>
      </div>

      <FormularioProyecto proyecto={editando} onCerrar={() => setEditando(null)} />
    </div>
  );
}

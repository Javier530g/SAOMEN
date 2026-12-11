import { useMemo, useState } from 'react';
import type { Id, RegistroTiempo } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { Modal, useConfirmar } from '../componentes/Modal';
import { Campo, TextoAuto } from '../componentes/comunes';
import { Icono } from '../componentes/Icono';
import { useAviso } from '../componentes/Avisos';
import { CampoResponsable, useFiltroPersona } from '../componentes/Equipo';
import { ahora, nuevoId } from '../logica/util';
import { hoyISO } from '../logica/fechas';
import { estadoPack, formatoMinutos, packPorDefecto, proyectoAbierto } from '../logica/web';
import { useWeb } from './EstadoWeb';

/** Duraciones de un toque. */
const RAPIDOS = [15, 30, 45, 60, 90, 120];

/**
 * «Apuntar tiempo»: cuánto se ha dedicado a un cliente, a qué proyecto y si
 * se descuenta de su pack de horas. Si el proyecto está entregado (o no hay
 * proyecto), se propone descontarlo del pack más antiguo que tenga horas.
 * Cerrar la ventana no apunta nada; si venía del cronómetro, este sigue.
 */
export function ApuntarTiempo() {
  const { datos, acciones } = useDatos();
  const { tiempoAbierto, apuntar, descartarCrono } = useWeb();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [yo] = useFiltroPersona();
  const [b, setB] = useState<RegistroTiempo | null>(null);
  const [previo, setPrevio] = useState(tiempoAbierto);
  const hoy = hoyISO();

  /** Pack que se propone para ese cliente y proyecto. */
  const packAuto = (clienteId: Id, proyectoId: Id | null, sinEste?: Id) => {
    const proyecto = datos.proyectos.find((p) => p.id === proyectoId);
    if (proyecto && proyectoAbierto(proyecto.estado)) return null;
    return packPorDefecto(clienteId, datos.packs, datos.tiempos.filter((t) => t.id !== sinEste), hoy)?.id ?? null;
  };

  if (tiempoAbierto !== previo) {
    setPrevio(tiempoAbierto);
    if (tiempoAbierto && 'nuevo' in tiempoAbierto) {
      const n = tiempoAbierto.nuevo;
      const activos = datos.clientesWeb.filter((c) => c.activo);
      const clienteId = n.clienteId ?? (activos.length === 1 ? activos[0].id : '');
      const proyectoId = n.proyectoId ?? null;
      setB({
        id: nuevoId(),
        clienteId,
        proyectoId,
        packId: n.packId !== undefined ? n.packId : clienteId ? packAuto(clienteId, proyectoId) : null,
        fecha: n.fecha ?? hoy,
        minutos: n.minutos ?? 0,
        descripcion: n.descripcion ?? '',
        persona: n.persona !== undefined ? n.persona : yo,
        creadoEn: ahora(),
      });
    } else if (tiempoAbierto && 'id' in tiempoAbierto) {
      setB(datos.tiempos.find((t) => t.id === tiempoAbierto.id) ?? null);
    } else setB(null);
  }

  const clientes = useMemo(
    () =>
      datos.clientesWeb
        .filter((c) => c.activo || c.id === b?.clienteId)
        .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')),
    [datos.clientesWeb, b?.clienteId],
  );

  if (!tiempoAbierto || !b) return null;
  const esNuevo = !datos.tiempos.some((t) => t.id === b.id);
  const desdeCrono = 'nuevo' in tiempoAbierto && !!tiempoAbierto.desdeCrono;
  const proyectos = datos.proyectos.filter((p) => p.clienteId === b.clienteId);
  const abiertos = proyectos.filter((p) => proyectoAbierto(p.estado));
  const entregados = proyectos.filter((p) => !proyectoAbierto(p.estado));
  const packs = datos.packs.filter((p) => p.clienteId === b.clienteId).sort((x, y) => x.compradoEn.localeCompare(y.compradoEn));
  // Lo que queda del pack sin contar este registro (al editarlo).
  const otros = datos.tiempos.filter((t) => t.id !== b.id);
  const pack = packs.find((p) => p.id === b.packId);
  const ePack = pack ? estadoPack(pack, otros, hoy) : null;
  const horas = Math.floor(b.minutos / 60);
  const minutos = b.minutos % 60;
  const valido = !!b.clienteId && b.minutos > 0;
  const cerrar = () => apuntar(null);
  const set = (c: Partial<RegistroTiempo>) => setB({ ...b, ...c });

  function guardar() {
    if (!b || !valido) return;
    const r = { ...b, descripcion: b.descripcion.trim() };
    acciones.guardarWeb('tiempos', r);
    if (desdeCrono) descartarCrono();
    cerrar();
    aviso(esNuevo ? `${formatoMinutos(r.minutos)} apuntados` : 'Guardado', 'ok');
  }

  async function eliminar() {
    if (!b) return;
    const ok = await confirmar({ titulo: '¿Borrar este tiempo?', mensaje: `${formatoMinutos(b.minutos)} del ${b.fecha.split('-').reverse().join('/')}.`, aceptar: 'Borrar', peligro: true });
    if (!ok) return;
    const r = b;
    acciones.eliminarWeb('tiempos', [r.id]);
    cerrar();
    aviso('Tiempo borrado', 'ok', () => acciones.guardarWeb('tiempos', r));
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Apuntar tiempo' : 'Tiempo apuntado'}
      onCerrar={cerrar}
      ancho={560}
      pie={
        <>
          {!esNuevo && (
            <button className="boton empujar-izquierda" onClick={eliminar}>
              <Icono nombre="papelera" tam={18} /> Borrar
            </button>
          )}
          <button className="boton" onClick={cerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" disabled={!valido} onClick={guardar}>
            {esNuevo ? 'Apuntar' : 'Guardar'}
          </button>
        </>
      }
    >
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        {desdeCrono && (
          <p className="aviso-crono campo-completo">
            <Icono nombre="cronometro" tam={18} /> El cronómetro sigue contando hasta que lo apuntes.
          </p>
        )}
        <Campo etiqueta="Cliente *">
          <select
            value={b.clienteId}
            onChange={(e) => {
              const clienteId = e.target.value;
              set({ clienteId, proyectoId: null, packId: clienteId ? packAuto(clienteId, null, b.id) : null });
            }}
          >
            <option value="">Elige un cliente</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Proyecto">
          <select
            value={b.proyectoId ?? ''}
            disabled={!b.clienteId}
            onChange={(e) => {
              const proyectoId = e.target.value || null;
              set({ proyectoId, packId: packAuto(b.clienteId, proyectoId, b.id) });
            }}
          >
            <option value="">{proyectos.length ? 'Ninguno (retoques, soporte…)' : 'Sin proyectos'}</option>
            {abiertos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
            {entregados.length > 0 && (
              <optgroup label="Entregados">
                {entregados.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Campo>
        <Campo
          etiqueta="¿Se descuenta de un pack de horas?"
          ancho="completo"
          ayuda={
            ePack ? (
              <span className={ePack.quedan - b.minutos < 0 ? 'ayuda-pasado' : ''}>
                {ePack.quedan - b.minutos < 0
                  ? `Se pasa del pack en ${formatoMinutos(b.minutos - Math.max(0, ePack.quedan))}.`
                  : `Quedan ${formatoMinutos(ePack.quedan)}; después, ${formatoMinutos(ePack.quedan - b.minutos)}.`}
                {ePack.nivel === 'caducado' && ' Este pack está caducado.'}
              </span>
            ) : b.clienteId && packs.length === 0 ? (
              'Este cliente no tiene packs de horas.'
            ) : undefined
          }
        >
          <select value={b.packId ?? ''} disabled={!b.clienteId || packs.length === 0} onChange={(e) => set({ packId: e.target.value || null })}>
            <option value="">No, no se descuenta</option>
            {packs.map((p) => {
              const e = estadoPack(p, otros, hoy);
              const extra = e.nivel === 'agotado' ? 'agotado' : e.nivel === 'caducado' ? 'caducado' : `quedan ${formatoMinutos(e.quedan)}`;
              return (
                <option key={p.id} value={p.id}>
                  {p.nombre} · {extra}
                </option>
              );
            })}
          </select>
        </Campo>
        <div className="campo campo-completo">
          <span className="campo-etiqueta" id="etiqueta-duracion">
            Tiempo *
          </span>
          <div className="duracion" role="group" aria-labelledby="etiqueta-duracion">
            <label className="duracion-caja">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                value={horas || ''}
                placeholder="0"
                onChange={(e) => set({ minutos: Math.max(0, Math.min(99, Math.floor(Number(e.target.value) || 0))) * 60 + minutos })}
                aria-label="Horas"
              />
              <span>h</span>
            </label>
            <label className="duracion-caja">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                step={5}
                value={minutos || ''}
                placeholder="0"
                onChange={(e) => set({ minutos: horas * 60 + Math.max(0, Math.min(59, Math.floor(Number(e.target.value) || 0))) })}
                aria-label="Minutos"
              />
              <span>min</span>
            </label>
          </div>
          <div className="chips-filtro duracion-rapida">
            {RAPIDOS.map((m) => (
              <button key={m} type="button" className={`chip-filtro ${b.minutos === m ? 'activo' : ''}`} onClick={() => set({ minutos: m })}>
                {formatoMinutos(m)}
              </button>
            ))}
          </div>
        </div>
        <Campo etiqueta="¿Qué se ha hecho?" ancho="completo">
          <TextoAuto
            value={b.descripcion}
            onChange={(e) => set({ descripcion: e.target.value })}
            placeholder="Cambiar las fotos de la portada, ajustar el menú…"
          />
        </Campo>
        <Campo etiqueta="Día">
          <input type="date" value={b.fecha} onChange={(e) => e.target.value && set({ fecha: e.target.value })} />
        </Campo>
        <CampoResponsable etiqueta="¿Quién?" valor={b.persona} onCambiar={(persona) => set({ persona })} />
      </form>
    </Modal>
  );
}

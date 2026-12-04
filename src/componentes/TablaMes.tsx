import { useRef, useState, type CSSProperties } from 'react';
import type { Ajustes, CampoOpcional, FechaISO, Id, Mes, Pieza, TipoPieza } from '../modelo/tipos';
import { ESTADOS_PIEZA, TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO, etiquetaCampo, etiquetaEstado } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { fechaCorta, mesDeFecha } from '../logica/fechas';
import { conEstado, conFecha, estaRetrasada, nuevaPieza, ordenarPiezas } from '../logica/piezas';
import { Icono, ICONO_TIPO } from './Icono';
import { TextoAuto } from './comunes';
import { useAviso } from './Avisos';

/**
 * El doc mensual convertido en tabla editable: mismas columnas
 * (Tipo · Objetivo · Contenido · Copy · Fecha) + Estado. Se escribe
 * directamente en cada celda y se guarda solo. En móvil cada fila es una
 * tarjeta.
 */
export function TablaMes({ piezas, clienteId, mes }: { piezas: Pieza[]; clienteId: Id; mes: Mes }) {
  const { datos } = useDatos();
  const ordenadas = ordenarPiezas(piezas);
  const activo = (campo: CampoOpcional, tipo?: TipoPieza) =>
    tipo ? datos.ajustes.camposActivos[tipo].includes(campo) : TIPOS_PIEZA.some((t) => datos.ajustes.camposActivos[t].includes(campo));
  const columnas = {
    objetivo: activo('objetivo'),
    copy: activo('copy'),
  };

  return (
    <div className={`tabla-mes ${columnas.objetivo ? '' : 'sin-objetivo'} ${columnas.copy ? '' : 'sin-copy'}`}>
      {ordenadas.length > 0 && (
      <div className="tabla-cabecera" aria-hidden="true">
        <span>Tipo</span>
        {columnas.objetivo && <span>Objetivo</span>}
        <span>Contenido</span>
        {columnas.copy && <span>Copy</span>}
        <span>Fecha</span>
        <span>Estado</span>
        <span />
      </div>
      )}
      {ordenadas.map((p) => (
        <FilaEditable key={p.id} pieza={p} ajustes={datos.ajustes} />
      ))}
      <AltaEnTabla clienteId={clienteId} mes={mes} />
    </div>
  );
}

function FilaEditable({ pieza: p, ajustes }: { pieza: Pieza; ajustes: Ajustes }) {
  const { acciones } = useDatos();
  const { abrirPieza } = useTrabajo();
  const activos = ajustes.camposActivos[p.tipo];
  const ve = (c: CampoOpcional) => activos.includes(c);
  const set = (cambios: Partial<Pieza>) => acciones.guardarPieza({ ...p, ...cambios });
  const retrasada = estaRetrasada(p);

  return (
    <div className={`fila-tabla fila-${p.estado} ${retrasada ? 'fila-retrasada' : ''}`}>
      <div className="celda celda-tipo">
        <label className="select-icono">
          <Icono nombre={ICONO_TIPO[p.tipo]} tam={18} />
          <select value={p.tipo} onChange={(e) => set({ tipo: e.target.value as TipoPieza })} aria-label="Tipo">
            {TIPOS_PIEZA.map((t) => (
              <option key={t} value={t}>
                {ETIQUETA_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="celda celda-objetivo">
        {ve('objetivo') && (
          <select
            className="celda-input"
            value={p.objetivo}
            onChange={(e) => set({ objetivo: e.target.value })}
            aria-label="Objetivo"
          >
            <option value="">Objetivo…</option>
            {[...new Set([...ajustes.objetivos, p.objetivo].filter(Boolean))].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="celda celda-contenido">
        <TextoAuto
          className="celda-input celda-titulo"
          value={p.titulo}
          placeholder={`Título del ${ETIQUETA_TIPO[p.tipo].toLowerCase()}`}
          onChange={(e) => set({ titulo: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          aria-label="Título"
        />
        {ve('contenido') && (
          <TextoAuto
            className="celda-input"
            value={p.contenido}
            placeholder="Contenido / idea"
            onChange={(e) => set({ contenido: e.target.value })}
            aria-label="Contenido"
          />
        )}
      </div>

      <div className="celda celda-copy">
        {ve('copy') && (
          <TextoAuto
            className="celda-input"
            value={p.copy}
            placeholder={etiquetaCampo('copy', p.tipo)}
            onChange={(e) => set({ copy: e.target.value })}
            aria-label={etiquetaCampo('copy', p.tipo)}
          />
        )}
      </div>

      <div className="celda celda-fecha">
        <input
          type="date"
          className="celda-input"
          value={p.fecha ?? ''}
          onChange={(e) => acciones.guardarPieza(conFecha(p, e.target.value || null))}
          aria-label="Fecha"
        />
        <span className={`fecha-texto ${retrasada ? 'texto-retrasada' : ''}`}>
          {p.fecha ? fechaCorta(p.fecha) : 'Sin fecha'}
          {p.hora && ` · ${p.hora}`}
        </span>
      </div>

      <div className="celda celda-estado">
        <select
          className={`select-estado estado-${p.estado}`}
          value={p.estado}
          onChange={(e) => acciones.guardarPieza(conEstado(p, e.target.value as Pieza['estado']))}
          aria-label="Estado"
        >
          {ESTADOS_PIEZA.map((e) => (
            <option key={e} value={e}>
              {etiquetaEstado(e, p.tipo)}
            </option>
          ))}
        </select>
        {ve('avisos') && (
          <div className="avisos-fila">
            <button
              className={`toggle-aviso aviso-info ${p.necesitaInfo ? 'activo' : ''}`}
              onClick={() => set({ necesitaInfo: !p.necesitaInfo })}
              aria-pressed={p.necesitaInfo}
              title="Información necesaria"
            >
              Info
            </button>
            <button
              className={`toggle-aviso aviso-prep ${p.preparacionPrevia ? 'activo' : ''}`}
              onClick={() => set({ preparacionPrevia: !p.preparacionPrevia })}
              aria-pressed={p.preparacionPrevia}
              title="Preparación previa"
            >
              Prep.
            </button>
          </div>
        )}
      </div>

      <div className="celda celda-acciones">
        <button className="boton-icono" onClick={() => abrirPieza(p.id)} aria-label="Abrir ficha completa" title="Abrir ficha">
          <Icono nombre={ve('guion') && p.guion.trim() ? 'guion' : 'der'} />
        </button>
      </div>
    </div>
  );
}

/** Barra para añadir filas rápido: tipo, fecha, título y Enter. */
function AltaEnTabla({ clienteId, mes }: { clienteId: Id; mes: Mes }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const [tipo, setTipo] = useState<TipoPieza>('reel');
  const [fecha, setFecha] = useState<FechaISO | ''>('');
  const [titulo, setTitulo] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  function anadir(e: React.FormEvent) {
    e.preventDefault();
    const f = fecha || null;
    acciones.guardarPieza(
      nuevaPieza({
        clienteId,
        tipo,
        mes: f ? mesDeFecha(f) : mes,
        fecha: f,
        titulo: titulo.trim(),
        responsable: datos.clientes.find((c) => c.id === clienteId)?.responsable ?? null,
        orden: Date.now(),
      }),
    );
    if (f && mesDeFecha(f) !== mes) aviso(`Añadido en ${fechaCorta(f)} (otro mes)`);
    setTitulo('');
    ref.current?.focus();
  }

  return (
    <form className="alta-tabla" onSubmit={anadir}>
      <div className="segmentado" role="radiogroup" aria-label="Tipo de la nueva pieza">
        {TIPOS_PIEZA.map((t) => (
          <button
            type="button"
            key={t}
            role="radio"
            aria-checked={tipo === t}
            className={tipo === t ? 'activo' : ''}
            onClick={() => setTipo(t)}
            title={ETIQUETA_TIPO[t]}
          >
            <Icono nombre={ICONO_TIPO[t]} tam={18} />
            <span className="solo-ancho">{ETIQUETA_TIPO[t]}</span>
          </button>
        ))}
      </div>
      <input
        type="date"
        value={fecha}
        min={`${mes}-01`}
        onChange={(e) => setFecha(e.target.value)}
        aria-label="Fecha de la nueva pieza"
        style={{ '--ancho': '160px' } as CSSProperties}
      />
      <input
        ref={ref}
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Título y Enter para añadir"
        aria-label="Título de la nueva pieza"
      />
      <button className="boton boton-primario" type="submit">
        <Icono nombre="mas" /> Añadir
      </button>
    </form>
  );
}

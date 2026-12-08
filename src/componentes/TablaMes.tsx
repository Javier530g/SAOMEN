import { useRef, useState, type CSSProperties } from 'react';
import type { Ajustes, CampoOpcional, FechaISO, Id, Mes, Pieza, TipoPieza } from '../modelo/tipos';
import { TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO, etiquetaCampo, etiquetaEstado } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { fechaCorta, mesDeFecha } from '../logica/fechas';
import { conEstado, conFecha, estaRetrasada, estadosDe, nuevaPieza, ordenarPiezas, textoMovida, tituloVisible } from '../logica/piezas';
import { Icono, ICONO_TIPO } from './Icono';
import { TextoAuto } from './comunes';
import { useMedia } from './useMedia';
import { useAviso } from './Avisos';
import { useAvisoChoque } from './MoverPieza';

const CLAVE_DETALLE = 'saomen:tablaDetalle';

/**
 * En móvil y tablet la tabla se ve compacta (una línea por pieza) o en
 * tarjetas editables. Se recuerda en el dispositivo.
 */
export function useTablaCompacta(): [boolean, (v: boolean) => void] {
  const [compacta, setEstado] = useState(() => localStorage.getItem(CLAVE_DETALLE) !== '1');
  const set = (v: boolean) => {
    if (v) localStorage.removeItem(CLAVE_DETALLE);
    else localStorage.setItem(CLAVE_DETALLE, '1');
    setEstado(v);
  };
  return [compacta, set];
}

/**
 * El doc mensual convertido en tabla editable: mismas columnas
 * (Tipo · Objetivo · Contenido · Copy · Fecha) + Estado. Se escribe
 * directamente en cada celda y se guarda solo. En pantallas estrechas cada
 * fila es una línea compacta o, si se prefiere, una tarjeta editable.
 */
export function TablaMes({ piezas, clienteId, mes, compacta = false }: { piezas: Pieza[]; clienteId: Id; mes: Mes; compacta?: boolean }) {
  const { datos } = useDatos();
  const estrecha = useMedia('(max-width: 959px)');
  const enLineas = compacta && estrecha;
  const ordenadas = ordenarPiezas(piezas);
  const activo = (campo: CampoOpcional, tipo?: TipoPieza) =>
    tipo ? datos.ajustes.camposActivos[tipo].includes(campo) : TIPOS_PIEZA.some((t) => datos.ajustes.camposActivos[t].includes(campo));
  const columnas = {
    objetivo: activo('objetivo'),
    copy: activo('copy'),
  };

  return (
    <div className={`tabla-mes ${enLineas ? 'tabla-compacta' : ''} ${columnas.objetivo ? '' : 'sin-objetivo'} ${columnas.copy ? '' : 'sin-copy'}`}>
      {ordenadas.length > 0 && !enLineas && (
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
      {ordenadas.map((p) =>
        enLineas ? (
          <FilaCompacta key={p.id} pieza={p} ajustes={datos.ajustes} />
        ) : (
          <FilaEditable key={p.id} pieza={p} ajustes={datos.ajustes} />
        ),
      )}
      <AltaEnTabla clienteId={clienteId} mes={mes} />
    </div>
  );
}

function FilaEditable({ pieza: p, ajustes }: { pieza: Pieza; ajustes: Ajustes }) {
  const { acciones } = useDatos();
  const { abrirPieza, moverPieza } = useTrabajo();
  const aviso = useAviso();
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
          onChange={(e) => {
            const f = e.target.value || null;
            acciones.guardarPieza(conFecha(p, f));
            // Pasa al mes de su nueva fecha y sale de esta tabla.
            if (f && mesDeFecha(f) !== p.mes) aviso(textoMovida(p.mes, f), 'ok', () => acciones.guardarPieza(p));
          }}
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
          {estadosDe(p).map((e) => (
            <option key={e} value={e}>
              {etiquetaEstado(e, p.tipo)}
            </option>
          ))}
        </select>
      </div>

      <div className="celda celda-acciones">
        <button className="boton-icono" onClick={() => abrirPieza(p.id)} aria-label="Abrir ficha completa" title="Abrir ficha">
          <Icono nombre={ve('guion') && p.guion.trim() ? 'guion' : 'der'} />
        </button>
        <button className="boton-icono solo-tabla" onClick={() => moverPieza(p.id)} aria-label="Mover" title="Mover">
          <Icono nombre="mover" tam={18} />
        </button>
      </div>
    </div>
  );
}

/** Una línea por pieza: tipo, título y día; el estado se cambia ahí mismo y lo demás en la ficha. */
function FilaCompacta({ pieza: p, ajustes }: { pieza: Pieza; ajustes: Ajustes }) {
  const { acciones } = useDatos();
  const { abrirPieza } = useTrabajo();
  const retrasada = estaRetrasada(p);
  const objetivo = ajustes.camposActivos[p.tipo].includes('objetivo') ? p.objetivo : '';

  return (
    <div className={`fila-compacta fila-${p.estado} ${retrasada ? 'fila-retrasada' : ''}`}>
      <button className="fila-compacta-cuerpo" onClick={() => abrirPieza(p.id)} aria-label={`${ETIQUETA_TIPO[p.tipo]}: ${tituloVisible(p)}`}>
        <Icono nombre={ICONO_TIPO[p.tipo]} tam={18} />
        <span className="fila-compacta-textos">
          <span className={`fila-compacta-titulo ${p.titulo.trim() ? '' : 'tenue'}`}>{p.titulo.trim() || 'Sin título'}</span>
          <span className="fila-compacta-meta">
            <span className={retrasada ? 'texto-retrasada' : ''}>
              {p.fecha ? fechaCorta(p.fecha) : 'Sin fecha'}
              {p.hora && ` · ${p.hora}`}
            </span>
            {objetivo && <span>· {objetivo}</span>}
          </span>
        </span>
      </button>
      <select
        className={`select-estado estado-${p.estado}`}
        value={p.estado}
        onChange={(e) => acciones.guardarPieza(conEstado(p, e.target.value as Pieza['estado']))}
        aria-label="Estado"
      >
        {estadosDe(p).map((e) => (
          <option key={e} value={e}>
            {etiquetaEstado(e, p.tipo)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Barra para añadir filas rápido: tipo, fecha, título y Enter. */
function AltaEnTabla({ clienteId, mes }: { clienteId: Id; mes: Mes }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const avisarChoque = useAvisoChoque();
  const [tipo, setTipo] = useState<TipoPieza>('reel');
  const [fecha, setFecha] = useState<FechaISO | ''>('');
  const [titulo, setTitulo] = useState('');
  // Si se graba: lo elegido o, si no se ha tocado, lo normal del tipo (reels sí, historias no).
  const [grabarElegido, setGrabarElegido] = useState<boolean | null>(null);
  const grabar = grabarElegido ?? tipo === 'reel';
  const ref = useRef<HTMLInputElement>(null);

  function anadir(e: React.FormEvent) {
    e.preventDefault();
    const f = fecha || null;
    const nueva = nuevaPieza({
      clienteId,
      tipo,
      mes: f ? mesDeFecha(f) : mes,
      fecha: f,
      titulo: titulo.trim(),
      grabar: tipo === 'historia' && grabar,
      noSeGraba: tipo === 'reel' && !grabar,
      responsable: datos.clientes.find((c) => c.id === clienteId)?.responsable ?? null,
      orden: Date.now(),
    });
    acciones.guardarPieza(nueva);
    if (!avisarChoque(nueva) && f && mesDeFecha(f) !== mes) aviso(`Añadido en ${fechaCorta(f)} (otro mes)`);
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
            onClick={() => {
              setTipo(t);
              setGrabarElegido(null);
            }}
            title={ETIQUETA_TIPO[t]}
          >
            <Icono nombre={ICONO_TIPO[t]} tam={18} />
            <span className="solo-ancho">{ETIQUETA_TIPO[t]}</span>
          </button>
        ))}
      </div>
      {(tipo === 'historia' || tipo === 'reel') && (
        <label className="interruptor alta-tabla-grabar" title="Si hay que grabarlo, sale en «Por grabar»">
          <input type="checkbox" checked={grabar} onChange={(e) => setGrabarElegido(e.target.checked)} />
          <span>Se graba</span>
        </label>
      )}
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

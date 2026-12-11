import { useState, type CSSProperties } from 'react';
import type { Cliente, EstadoPieza, TipoPieza } from '../modelo/tipos';
import { ESTADOS_PIEZA, TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO } from '../modelo/catalogo';
import { FILTROS_VACIOS, hayFiltros, type Filtros } from '../logica/piezas';
import { Icono, ICONO_ESTADO, ICONO_TIPO } from './Icono';

function alternar<T>(lista: T[], v: T): T[] {
  return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
}

/** Buscador + panel desplegable de filtros por cliente, tipo, estado y avisos. */
export function BarraFiltros({
  filtros,
  onCambiar,
  clientes,
  extra,
}: {
  filtros: Filtros;
  onCambiar: (f: Filtros) => void;
  /** Lista vacía = no se muestra el filtro de clientes. */
  clientes: Cliente[];
  extra?: React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const n = filtros.clientes.length + filtros.tipos.length + filtros.estados.length;
  return (
    <div className="filtros">
      <div className="barra-herramientas">
        <div className="buscador">
          <Icono nombre="buscar" tam={18} />
          <input
            type="search"
            placeholder="Buscar título, copy, guion…"
            value={filtros.texto}
            onChange={(e) => onCambiar({ ...filtros, texto: e.target.value })}
          />
        </div>
        {/* En el móvil, solo los iconos (y el número de filtros): así todo cabe en una línea */}
        <button
          className={`boton boton-filtros ${n > 0 ? 'boton-suave' : ''}`}
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          aria-label={n > 0 ? `Filtros (${n})` : 'Filtros'}
        >
          <Icono nombre="filtro" tam={18} />
          <span className="solo-ancho">Filtros{n > 0 ? ` (${n})` : ''}</span>
          {n > 0 && <span className="filtros-cuenta">{n}</span>}
        </button>
        {hayFiltros(filtros) && (
          <button className="boton boton-pequeno boton-limpiar" onClick={() => onCambiar(FILTROS_VACIOS)} aria-label="Limpiar filtros" title="Limpiar filtros">
            <Icono nombre="cerrar" tam={16} />
            <span className="solo-ancho">Limpiar</span>
          </button>
        )}
        {extra}
      </div>

      {abierto && (
        <div className="panel-filtros">
          {clientes.length > 1 && (
            <div className="grupo-filtro">
              <span className="campo-etiqueta">Clientes</span>
              <div className="chips-filtro">
                {clientes.map((c) => (
                  <button
                    key={c.id}
                    className={`chip-filtro ${filtros.clientes.includes(c.id) ? 'activo' : ''}`}
                    style={{ '--color-cliente': c.color } as CSSProperties}
                    onClick={() => onCambiar({ ...filtros, clientes: alternar(filtros.clientes, c.id) })}
                  >
                    <span className="punto-cliente" />
                    {c.nombreComercial}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grupo-filtro">
            <span className="campo-etiqueta">Tipo</span>
            <div className="chips-filtro">
              {TIPOS_PIEZA.map((t: TipoPieza) => (
                <button
                  key={t}
                  className={`chip-filtro ${filtros.tipos.includes(t) ? 'activo' : ''}`}
                  onClick={() => onCambiar({ ...filtros, tipos: alternar(filtros.tipos, t) })}
                >
                  <Icono nombre={ICONO_TIPO[t]} tam={16} />
                  {ETIQUETA_TIPO[t]}
                </button>
              ))}
            </div>
          </div>
          <div className="grupo-filtro">
            <span className="campo-etiqueta">Estado</span>
            <div className="chips-filtro">
              {ESTADOS_PIEZA.map((e: EstadoPieza) => (
                <button
                  key={e}
                  className={`chip-filtro ${filtros.estados.includes(e) ? 'activo' : ''}`}
                  onClick={() => onCambiar({ ...filtros, estados: alternar(filtros.estados, e) })}
                >
                  <span className={`chip-estado estado-icono-${e}`}>
                    <Icono nombre={ICONO_ESTADO[e]} tam={11} />
                  </span>
                  {ETIQUETA_ESTADO[e]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Explica de un vistazo qué significa cada color e icono. */
export function Leyenda() {
  return (
    <div className="leyenda" aria-label="Leyenda">
      {ESTADOS_PIEZA.map((e) => (
        <span key={e}>
          <span className={`chip-estado estado-icono-${e}`}>
            <Icono nombre={ICONO_ESTADO[e]} tam={11} />
          </span>
          {ETIQUETA_ESTADO[e]}
        </span>
      ))}
    </div>
  );
}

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
  const n =
    filtros.clientes.length + filtros.tipos.length + filtros.estados.length + (filtros.soloAvisos ? 1 : 0);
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
        <button className={`boton ${n > 0 ? 'boton-suave' : ''}`} onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>
          <Icono nombre="filtro" tam={18} />
          <span>Filtros{n > 0 ? ` (${n})` : ''}</span>
        </button>
        {hayFiltros(filtros) && (
          <button className="boton boton-pequeno" onClick={() => onCambiar(FILTROS_VACIOS)}>
            Limpiar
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
              <button
                className={`chip-filtro ${filtros.soloAvisos ? 'activo' : ''}`}
                onClick={() => onCambiar({ ...filtros, soloAvisos: !filtros.soloAvisos })}
              >
                <span className="puntos-aviso">
                  <span className="punto punto-info" />
                  <span className="punto punto-prep" />
                </span>
                Con avisos
              </button>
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
      <span>
        <span className="punto punto-info" /> Info necesaria
      </span>
      <span>
        <span className="punto punto-prep" /> Preparación previa
      </span>
    </div>
  );
}

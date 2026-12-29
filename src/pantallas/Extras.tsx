import { useMemo, useState } from 'react';
import type { Cliente, Extra, Mes, Pieza, TipoExtra } from '../modelo/tipos';
import { TIPOS_EXTRA } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useIr } from '../estado/Navegacion';
import { Modal, useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { Icono, ICONO_TIPO, type NombreIcono } from '../componentes/Icono';
import { NumeroPasos } from '../componentes/comunes';
import { conTecladoFisico } from '../componentes/useMedia';
import { ElegirFecha, ElegirMes, LineaIva, Seccion, finDeMes } from '../cobros/PiezasCobro';
import { centimosDeTexto, conIva, formatoEuros, textoDeCentimos } from '../logica/cobros';
import {
  ETIQUETA_ESTADO_EXTRA,
  ETIQUETA_EXTRA,
  ETIQUETA_EXTRA_PLURAL,
  cobroDeExtra,
  cobroDeExtras,
  comparacionPlan,
  conceptoExtras,
  estadoExtra,
  extraDePieza,
  extrasPorMes,
  grupoDe,
  nuevoExtra,
  resumenExtras,
  totalExtra,
  type EstadoExtra,
} from '../logica/extras';
import { hoyISO, mesActual, nombreMes, nombreMesCapital, sumarMeses } from '../logica/fechas';
import { ordenarPiezas, tituloVisible } from '../logica/piezas';
import { nuevoId } from '../logica/util';
import { diaConMes } from '../web/comunesWeb';
import { useIvaCliente } from '../cobros/Condiciones';

/**
 * Contenido extra de un cliente de redes: lo que se le hace de más, apuntado
 * para cobrárselo. Se cobra de una vez (crea un cobro en Cobros).
 */

const ICONO_EXTRA: Record<TipoExtra, NombreIcono> = { ...ICONO_TIPO, otro: 'estrella' };

const PISTA: Record<TipoExtra, string> = {
  reel: 'Reel de Navidad',
  carrusel: 'Carrusel de rebajas',
  post: 'Publicación del evento',
  historia: 'Historias de la inauguración',
  otro: 'Sesión de fotos, anuncios…',
};

const GRUPO_UNO = { publicaciones: 'publicación', historias: 'historia' } as const;
const cuenta = (n: number, grupo: keyof typeof GRUPO_UNO) => `${n} ${n === 1 ? GRUPO_UNO[grupo] : grupo}`;

/** Lo que dice cada extra: el título de su pieza (si está cargada) o lo que se escribió. */
function queEs(x: Extra, piezas: readonly Pieza[]): string {
  const p = x.piezaId ? piezas.find((q) => q.id === x.piezaId) : undefined;
  return (p?.titulo.trim() || x.descripcion).trim();
}

function tipoYCantidad(x: Pick<Extra, 'tipo' | 'cantidad'>): string {
  return x.cantidad > 1 ? `${x.cantidad} ${ETIQUETA_EXTRA_PLURAL[x.tipo].toLowerCase()}` : ETIQUETA_EXTRA[x.tipo];
}

/** Los extras de un cliente y cómo van (para el resumen y los avisos). */
export function useExtrasCliente(clienteId: string) {
  const { datos } = useDatos();
  return useMemo(() => {
    const extras = datos.extras.filter((x) => x.clienteId === clienteId);
    return { extras, resumen: resumenExtras(extras, datos.cobros) };
  }, [datos.extras, datos.cobros, clienteId]);
}

// ---------- La pestaña ----------

export function ExtrasCliente({ cliente, mes }: { cliente: Cliente; mes: Mes }) {
  const { datos } = useDatos();
  const { extras, resumen: r } = useExtrasCliente(cliente.id);
  const [editando, setEditando] = useState<Extra | null>(null);
  const [apuntando, setApuntando] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [precios, setPrecios] = useState(false);

  const plan = datos.planes.find((p) => p.id === cliente.planId);
  const piezasMes = useMemo(() => datos.piezas.filter((p) => p.clienteId === cliente.id && p.mes === mes), [datos.piezas, cliente.id, mes]);
  const deMas = comparacionPlan(plan, mes, piezasMes, extras).filter((c) => c.faltan > 0);
  const faltan = deMas.reduce((n, c) => n + c.faltan, 0);
  const grupos = extrasPorMes(extras);
  const nuevo = () => setEditando(nuevoExtra({ clienteId: cliente.id, mes, tipo: 'reel', precio: datos.ajustes.preciosExtra.reel }));

  return (
    <div className="extras-cliente">
      {extras.length > 0 && (
        <section className="tarjeta heroe-extras">
          <DibujoExtras />
          <div className="heroe-extras-cifras">
            <span className="heroe-cliente-etiqueta">Por cobrar</span>
            <b>
              {formatoEuros(r.porCobrar)}
              {r.porCobrar > 0 && <small> + IVA</small>}
            </b>
            <span className="tenue pequeno">
              {r.nPorCobrar === 0 ? 'Nada pendiente' : r.nPorCobrar === 1 ? '1 extra' : `${r.nPorCobrar} extras`}
              {r.nSinPrecio > 0 && <> · <span className="extras-sin-precio">{r.nSinPrecio} sin precio</span></>}
            </span>
          </div>
          <button className="boton boton-primario heroe-extras-cobrar" disabled={r.nPorCobrar === 0} onClick={() => setCobrando(true)}>
            <Icono nombre="euro" tam={18} /> Cobrar
          </button>
          {(r.enCobros > 0 || r.cobrado > 0 || r.nRegalos > 0) && (
            <div className="heroe-cliente-datos">
              {r.enCobros > 0 && (
                <span>
                  <i className="punto-estado-extra be-en-cobros" /> En Cobros <b>{formatoEuros(r.enCobros)}</b>
                </span>
              )}
              {r.cobrado > 0 && (
                <span>
                  <i className="punto-estado-extra be-cobrado" /> Cobrado <b>{formatoEuros(r.cobrado)}</b>
                </span>
              )}
              {r.nRegalos > 0 && (
                <span>
                  <i className="punto-estado-extra be-regalo" /> No se cobran <b>{r.nRegalos}</b>
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {faltan > 0 && (
        <div className="aviso-de-mas">
          <span className="aviso-de-mas-icono">
            <Icono nombre="estrella" tam={20} />
          </span>
          <div className="aviso-de-mas-texto">
            <b>
              {nombreMesCapital(mes, false)} lleva más de lo que incluye su plan
            </b>
            <span>
              {deMas
                .map((c) => `${cuenta(c.hechas, c.grupo)} (el plan incluye ${c.plan})`)
                .join(' · ')}
              . {faltan === 1 ? 'Hay 1 de más sin apuntar.' : `Hay ${faltan} de más sin apuntar.`}
            </span>
          </div>
          <button className="boton boton-suave" onClick={() => setApuntando(true)}>
            Elegir cuáles
          </button>
        </div>
      )}

      <div className="barra-extras">
        <button className="boton boton-primario" onClick={nuevo}>
          <Icono nombre="mas" /> Añadir extra
        </button>
        <button className="boton" onClick={() => setPrecios(true)}>
          <Icono nombre="euro" tam={18} /> Precios
        </button>
      </div>

      {extras.length === 0 ? (
        <div className="vacio-extras">
          <DibujoExtras grande />
          <b>Aún no hay contenido extra</b>
          <p className="tenue">Apunta aquí lo que hagáis de más (un reel, unas historias, una sesión de fotos…) y cóbralo de una vez cuando queráis.</p>
        </div>
      ) : (
        grupos.map((g) => {
          const total = g.extras.filter((x) => !x.regalo).reduce((n, x) => n + totalExtra(x), 0);
          return (
            <section key={g.mes} className="extras-mes">
              <h3 className="extras-mes-titulo">
                {nombreMesCapital(g.mes)}
                {total > 0 && <span>{formatoEuros(total)}</span>}
              </h3>
              <div className="baldosas-extras">
                {g.extras.map((x) => (
                  <BaldosaExtra key={x.id} extra={x} estado={estadoExtra(x, datos.cobros)} que={queEs(x, datos.piezas)} onClick={() => setEditando(x)} />
                ))}
              </div>
            </section>
          );
        })
      )}

      {editando && <FormularioExtra extra={editando} onCerrar={() => setEditando(null)} />}
      {apuntando && <ApuntarPiezas cliente={cliente} mes={mes} onCerrar={() => setApuntando(false)} />}
      {cobrando && <CobrarExtras cliente={cliente} onCerrar={() => setCobrando(false)} />}
      {precios && <PreciosExtra onCerrar={() => setPrecios(false)} />}
    </div>
  );
}

function BaldosaExtra({ extra: x, estado, que, onClick }: { extra: Extra; estado: EstadoExtra; que: string; onClick: () => void }) {
  const total = totalExtra(x);
  return (
    <button className={`baldosa-extra be-${estado}`} onClick={onClick} aria-label={`${tipoYCantidad(x)}${que ? `: ${que}` : ''}. ${ETIQUETA_ESTADO_EXTRA[estado]}`}>
      <span className="baldosa-extra-arriba">
        <span className="baldosa-extra-icono">
          <Icono nombre={ICONO_EXTRA[x.tipo]} tam={20} />
        </span>
        <span className="baldosa-extra-estado">
          {estado === 'cobrado' && <Icono nombre="check" tam={13} />}
          {ETIQUETA_ESTADO_EXTRA[estado]}
        </span>
      </span>
      <span className="baldosa-extra-tipo">{tipoYCantidad(x)}</span>
      <span className="baldosa-extra-que">{que || <span className="tenue">Sin descripción</span>}</span>
      <span className={`baldosa-extra-importe ${estado === 'regalo' ? 'tachado' : ''}`}>
        {estado === 'sin-precio' ? 'Ponle precio' : estado === 'regalo' && total === 0 ? 'Detalle' : formatoEuros(total)}
      </span>
    </button>
  );
}

/** Tres piezas apiladas y una chispa: «algo de más». */
function DibujoExtras({ grande = false }: { grande?: boolean }) {
  const t = grande ? 96 : 64;
  return (
    <svg className="dibujo-extras" width={t} height={t} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="8" y="16" width="30" height="38" rx="6" className="dibujo-extras-atras" />
      <rect x="16" y="11" width="30" height="38" rx="6" className="dibujo-extras-medio" />
      <rect x="24" y="6" width="30" height="38" rx="6" className="dibujo-extras-delante" />
      <path d="M35 21.5l4 2.4-4 2.4z" className="dibujo-extras-play" />
      <path d="M50 38c.7 5.2 2.8 7.3 8 8-5.2.7-7.3 2.8-8 8-.7-5.2-2.8-7.3-8-8 5.2-.7 7.3-2.8 8-8z" className="dibujo-extras-chispa" />
    </svg>
  );
}

// ---------- Añadir o cambiar un extra ----------

export function FormularioExtra({ extra, onCerrar }: { extra: Extra; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const ir = useIr();
  const precios = datos.ajustes.preciosExtra;
  const guardado = datos.extras.find((x) => x.id === extra.id) ?? null;
  const cobro = guardado ? cobroDeExtra(guardado, datos.cobros) : null;
  const pieza = extra.piezaId ? datos.piezas.find((p) => p.id === extra.piezaId) : undefined;

  const [tipo, setTipo] = useState<TipoExtra>(extra.tipo);
  const [descripcion, setDescripcion] = useState(pieza?.titulo.trim() || extra.descripcion);
  const [cantidad, setCantidad] = useState(extra.cantidad);
  const [precioTexto, setPrecioTexto] = useState(textoDeCentimos(extra.precio));
  const [mes, setMes] = useState<Mes>(extra.mes);
  const [regalo, setRegalo] = useState(extra.regalo);

  const precio = centimosDeTexto(precioTexto);
  const precioMal = precioTexto.trim() !== '' && precio === null;
  const deSiempre = precios[tipo];
  const total = (precio ?? 0) * cantidad;
  // En un cobro: lo que cambia el importe se queda como está (el cobro ya está hecho).
  const fijo = cobro !== null;

  function cambiarTipo(t: TipoExtra) {
    // El precio sigue al tipo mientras sea el de siempre (o no haya).
    if (!fijo && (precioTexto.trim() === '' || precio === precios[tipo])) setPrecioTexto(textoDeCentimos(precios[t]));
    setTipo(t);
  }

  function guardar() {
    if (precioMal) return;
    const x: Extra = { ...extra, tipo, descripcion: descripcion.trim(), cantidad, precio: precio, mes, regalo };
    acciones.guardarExtras([x]);
    aviso(guardado ? 'Cambios guardados' : 'Extra apuntado', 'ok', () => (guardado ? acciones.guardarExtras([guardado]) : acciones.eliminarExtras([x.id])));
    onCerrar();
  }

  async function eliminar() {
    if (!guardado) return;
    const ok = await confirmar({
      titulo: '¿Quitar este extra?',
      mensaje: cobro ? `Ya está en el cobro «${cobro.concepto || 'Contenido extra'}»: el cobro se queda como está.` : undefined,
      aceptar: 'Quitar',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarExtras([guardado.id]);
    aviso('Extra quitado', 'ok', () => acciones.guardarExtras([guardado]));
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={guardado ? 'Contenido extra' : 'Nuevo extra'}
      onCerrar={onCerrar}
      ancho={560}
      clase="modal-extra"
      pie={
        <>
          {guardado && (
            <button className="boton boton-peligro-suave boton-pie-eliminar" onClick={eliminar}>
              <Icono nombre="papelera" tam={18} /> Quitar
            </button>
          )}
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={precioMal}>
            {guardado ? 'Guardar' : 'Apuntar'}
          </button>
        </>
      }
    >
      <div className="pasos-extra">
        {cobro && (
          <div className={`extra-en-cobro be-${estadoExtra(guardado!, datos.cobros)}`}>
            <Icono nombre={estadoExtra(guardado!, datos.cobros) === 'cobrado' ? 'check' : 'euro'} tam={18} />
            <span>
              {estadoExtra(guardado!, datos.cobros) === 'cobrado' ? 'Cobrado' : 'Ya está en Cobros'}: <b>{cobro.concepto || 'Contenido extra'}</b>
            </span>
            <button
              className="boton-enlace"
              onClick={() => {
                onCerrar();
                ir(`/cobros/${cobro.id}`);
              }}
            >
              Ver el cobro
            </button>
          </div>
        )}

        <Seccion icono="estrella" titulo="¿Qué habéis hecho de más?">
          <div className="tipos-extra" role="radiogroup" aria-label="Tipo">
            {TIPOS_EXTRA.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipo === t} className={`tipo-extra ${tipo === t ? 'activo' : ''}`} onClick={() => cambiarTipo(t)}>
                <Icono nombre={ICONO_EXTRA[t]} tam={22} />
                <span>{ETIQUETA_EXTRA[t]}</span>
              </button>
            ))}
          </div>
          <input
            className="entrada-grande"
            aria-label="Qué es"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder={PISTA[tipo]}
            autoFocus={!guardado && conTecladoFisico()}
            enterKeyHint="done"
          />
          {pieza && <p className="tenue pequeno extra-de-pieza"><Icono nombre="calendario" tam={14} /> Es una pieza del calendario{pieza.fecha ? ` (${diaConMes(pieza.fecha)})` : ''}.</p>}
        </Seccion>

        <div className="fila-extra">
          <Seccion icono="cuadricula" titulo="¿Cuántas?">
            {fijo ? <p className="valor-fijo">{cantidad}</p> : <NumeroPasos valor={cantidad} onCambiar={setCantidad} min={1} max={99} etiqueta="cantidad" />}
          </Seccion>
          <Seccion icono="euro" titulo={cantidad > 1 ? '¿Cuánto cada una?' : '¿Cuánto vale?'}>
            {fijo ? (
              <p className="valor-fijo">{precio !== null ? formatoEuros(precio) : 'Sin precio'}</p>
            ) : (
              <label className="entrada-euros entrada-euros-grande">
                <input inputMode="decimal" aria-label="Precio, sin IVA" value={precioTexto} onChange={(e) => setPrecioTexto(e.target.value)} placeholder="0" />
                <span>€</span>
              </label>
            )}
          </Seccion>
        </div>
        {fijo ? (
          <p className="tenue pequeno">Ya está en un cobro: el precio y cuántas se cambian en el cobro.</p>
        ) : precioMal ? (
          <p className="pie-error pequeno">Escribe solo el número, por ejemplo 60 o 59,90.</p>
        ) : (
          <p className="linea-total-extra">
            {precio !== null && precio > 0 ? (
              <>
                {cantidad > 1 && <>{cantidad} × {formatoEuros(precio)} = </>}
                <b>{formatoEuros(total)}</b> <span className="tenue">+ IVA</span>
              </>
            ) : (
              <span className="tenue">Sin precio: lo puedes poner luego.</span>
            )}
            {deSiempre !== null && precio !== deSiempre && (
              <button type="button" className="chip-filtro" onClick={() => setPrecioTexto(textoDeCentimos(deSiempre))}>
                El de siempre: {formatoEuros(deSiempre)}
              </button>
            )}
          </p>
        )}

        <Seccion icono="calendario" titulo="¿De qué mes es?">
          <ElegirMes valor={mes} onCambiar={setMes} min={sumarMeses(mesActual(), -24)} max={sumarMeses(mesActual(), 12)} />
        </Seccion>

        <Seccion icono="euro" titulo="¿Se cobra?">
          {fijo ? (
            <p className="tenue pequeno">Sí: ya está en un cobro.</p>
          ) : (
            <div className="opciones-grandes" role="radiogroup" aria-label="¿Se cobra?">
              <button type="button" role="radio" aria-checked={!regalo} className={`opcion-grande opcion-extra ${!regalo ? 'activo' : ''}`} onClick={() => setRegalo(false)}>
                <span className="opcion-extra-icono">
                  <Icono nombre="euro" tam={22} />
                </span>
                <b>Sí, se cobra</b>
                <span>Queda por cobrar hasta que lo pases a Cobros.</span>
              </button>
              <button type="button" role="radio" aria-checked={regalo} className={`opcion-grande opcion-extra ${regalo ? 'activo' : ''}`} onClick={() => setRegalo(true)}>
                <span className="opcion-extra-icono">
                  <Icono nombre="estrella" tam={22} />
                </span>
                <b>No, es un detalle</b>
                <span>Queda apuntado, pero no se cobra.</span>
              </button>
            </div>
          )}
        </Seccion>
      </div>
    </Modal>
  );
}

// ---------- Apuntar piezas del calendario ----------

function ApuntarPiezas({ cliente, mes, onCerrar }: { cliente: Cliente; mes: Mes; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const precios = datos.ajustes.preciosExtra;
  const yaExtras = new Set(datos.extras.map((x) => x.piezaId).filter(Boolean));
  const piezas = ordenarPiezas(datos.piezas.filter((p) => p.clienteId === cliente.id && p.mes === mes && !yaExtras.has(p.id)));
  const plan = datos.planes.find((p) => p.id === cliente.planId);
  const deMas = comparacionPlan(
    plan,
    mes,
    datos.piezas.filter((p) => p.clienteId === cliente.id && p.mes === mes),
    datos.extras.filter((x) => x.clienteId === cliente.id),
  ).filter((c) => c.faltan > 0);
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());

  const alternar = (id: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function apuntar() {
    const nuevos = piezas.filter((p) => elegidas.has(p.id)).map((p) => extraDePieza(p, precios));
    acciones.guardarExtras(nuevos);
    aviso(nuevos.length === 1 ? '1 extra apuntado' : `${nuevos.length} extras apuntados`, 'ok', () => acciones.eliminarExtras(nuevos.map((x) => x.id)));
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo="¿Cuáles son de más?"
      onCerrar={onCerrar}
      ancho={560}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={apuntar} disabled={elegidas.size === 0}>
            {elegidas.size === 0 ? 'Apuntar' : elegidas.size === 1 ? 'Apuntar 1' : `Apuntar ${elegidas.size}`}
          </button>
        </>
      }
    >
      <div className="pasos-extra">
        <p className="tenue">
          {deMas.length > 0
            ? `En ${nombreMes(mes, false)} hay ${deMas.map((c) => cuenta(c.faltan, c.grupo)).join(' y ')} de más. `
            : ''}
          Toca las piezas que se cobran aparte: quedarán apuntadas con su precio de siempre.
        </p>
        {piezas.length === 0 ? (
          <p className="tenue centrado">No quedan piezas de {nombreMes(mes, false)} sin apuntar.</p>
        ) : (
          <ul className="lista-elegir-piezas">
            {piezas.map((p) => {
              const sobra = deMas.some((c) => c.grupo === grupoDe(p.tipo));
              const si = elegidas.has(p.id);
              return (
                <li key={p.id}>
                  <button type="button" role="checkbox" aria-checked={si} className={`elegir-pieza ${si ? 'activo' : ''} ${sobra ? '' : 'apagada'}`} onClick={() => alternar(p.id)}>
                    <span className="elegir-pieza-check">{si && <Icono nombre="check" tam={16} />}</span>
                    <span className="baldosa-extra-icono">
                      <Icono nombre={ICONO_TIPO[p.tipo]} tam={18} />
                    </span>
                    <span className="elegir-pieza-texto">
                      <b>{tituloVisible(p)}</b>
                      <span>{p.fecha ? diaConMes(p.fecha) : 'Sin fecha'}</span>
                    </span>
                    <span className="elegir-pieza-precio">{precios[p.tipo] !== null ? formatoEuros(precios[p.tipo]!) : 'Sin precio'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

// ---------- Cobrar ----------

function CobrarExtras({ cliente, onCerrar }: { cliente: Cliente; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const ir = useIr();
  const hoy = hoyISO();
  const todos = datos.extras.filter((x) => x.clienteId === cliente.id);
  const porCobrar = todos.filter((x) => estadoExtra(x, datos.cobros) === 'por-cobrar').sort((a, b) => a.mes.localeCompare(b.mes) || a.creadoEn.localeCompare(b.creadoEn));
  const sinPrecio = todos.filter((x) => estadoExtra(x, datos.cobros) === 'sin-precio');
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(porCobrar.map((x) => x.id)));
  const [concepto, setConcepto] = useState<string | null>(null);
  // Los precios de los extras van sin IVA: se les suma el de siempre de este cliente.
  const ivaCliente = useIvaCliente('redes', cliente.id);
  const [iva, setIva] = useState(ivaCliente.pct);
  const [fecha, setFecha] = useState(hoy);

  const sel = porCobrar.filter((x) => elegidos.has(x.id));
  const base = sel.reduce((n, x) => n + totalExtra(x), 0);
  const total = conIva(base, iva);
  const nombre = concepto ?? conceptoExtras(sel);
  const pctIva = iva > 0 ? iva : 21;
  const unoDelQueViene = `${sumarMeses(hoy.slice(0, 7), 1)}-01`;

  const alternar = (id: string) =>
    setElegidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function cobrar() {
    if (sel.length === 0) return;
    const id = nuevoId();
    const cobro = cobroDeExtras({ id, clienteId: cliente.id, extras: sel, fecha, iva, concepto: nombre });
    acciones.guardarCobro(cobro);
    acciones.guardarExtras(sel.map((x) => ({ ...x, cobroId: id })));
    aviso(`Pasado a Cobros: ${formatoEuros(total)}`, 'ok', () => {
      acciones.eliminarCobro(id);
      acciones.guardarExtras(sel);
    });
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo="Cobrar el contenido extra"
      onCerrar={onCerrar}
      ancho={600}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={cobrar} disabled={sel.length === 0}>
            <Icono nombre="euro" tam={18} /> Pasar a Cobros
          </button>
        </>
      }
    >
      <div className="pasos-extra">
        <Seccion icono="estrella" titulo="¿Qué le cobráis?">
          <ul className="lista-elegir-piezas">
            {porCobrar.map((x) => {
              const si = elegidos.has(x.id);
              const que = queEs(x, datos.piezas);
              return (
                <li key={x.id}>
                  <button type="button" role="checkbox" aria-checked={si} className={`elegir-pieza ${si ? 'activo' : ''}`} onClick={() => alternar(x.id)}>
                    <span className="elegir-pieza-check">{si && <Icono nombre="check" tam={16} />}</span>
                    <span className="baldosa-extra-icono">
                      <Icono nombre={ICONO_EXTRA[x.tipo]} tam={18} />
                    </span>
                    <span className="elegir-pieza-texto">
                      <b>{que || tipoYCantidad(x)}</b>
                      <span>
                        {que ? `${tipoYCantidad(x)} · ` : ''}
                        {nombreMesCapital(x.mes, false)}
                      </span>
                    </span>
                    <span className="elegir-pieza-precio">{formatoEuros(totalExtra(x))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {sinPrecio.length > 0 && (
            <p className="aviso-suave pequeno">
              {sinPrecio.length === 1 ? '1 extra no tiene precio' : `${sinPrecio.length} extras no tienen precio`} y no entra: ponle precio desde su baldosa para cobrarlo.
            </p>
          )}
        </Seccion>

        <Seccion icono="editar" titulo="Nombre del cobro">
          <input className="entrada-grande" aria-label="Nombre del cobro" value={nombre} onChange={(e) => setConcepto(e.target.value)} />
        </Seccion>

        <Seccion icono="factura" titulo="IVA">
          <div className="chips-filtro chips-iva" role="radiogroup" aria-label="IVA">
            <button type="button" role="radio" aria-checked={iva > 0} className={`chip-filtro ${iva > 0 ? 'activo' : ''}`} onClick={() => setIva(pctIva)}>
              + IVA {pctIva} %
            </button>
            <button type="button" role="radio" aria-checked={iva <= 0} className={`chip-filtro ${iva <= 0 ? 'activo' : ''}`} onClick={() => setIva(0)}>
              Sin IVA
            </button>
          </div>
        </Seccion>

        <Seccion icono="calendario" titulo="¿Cuándo se lo cobráis?">
          <ElegirFecha
            valor={fecha}
            onCambiar={setFecha}
            rapidas={[
              ['Hoy', hoy],
              ['A fin de mes', finDeMes(hoy)],
              ['El día 1 que viene', unoDelQueViene],
            ]}
          />
        </Seccion>

        <LineaIva total={sel.length ? total : null} pct={iva} />
        <p className="tenue pequeno">
          Se crea un cobro de una vez en Cobros, con lo que incluye en sus notas. Allí apuntáis el pago cuando llegue. Si lo borráis, los extras vuelven a estar por cobrar.
          {' '}
          <button
            type="button"
            className="boton-enlace"
            onClick={() => {
              onCerrar();
              ir('/cobros');
            }}
          >
            Ir a Cobros
          </button>
        </p>
      </div>
    </Modal>
  );
}

// ---------- Precios de siempre ----------

export function PreciosExtra({ onCerrar }: { onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const aviso = useAviso();
  const [textos, setTextos] = useState<Record<TipoExtra, string>>(
    () => Object.fromEntries(TIPOS_EXTRA.map((t) => [t, textoDeCentimos(datos.ajustes.preciosExtra[t])])) as Record<TipoExtra, string>,
  );
  const valores = Object.fromEntries(TIPOS_EXTRA.map((t) => [t, centimosDeTexto(textos[t])])) as Record<TipoExtra, number | null>;
  const mal = TIPOS_EXTRA.some((t) => textos[t].trim() !== '' && valores[t] === null);

  function guardar() {
    if (mal) return;
    const antes = datos.ajustes;
    acciones.guardarAjustes({ ...antes, preciosExtra: valores });
    aviso('Precios guardados', 'ok', () => acciones.guardarAjustes(antes));
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo="Precio del contenido extra"
      onCerrar={onCerrar}
      ancho={480}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" onClick={guardar} disabled={mal}>
            Guardar
          </button>
        </>
      }
    >
      <div className="pasos-extra">
        <p className="tenue">Lo que cobráis por cada pieza de más, sin IVA. Se pone solo al apuntar un extra; cambiarlo no cambia lo ya apuntado.</p>
        <ul className="lista-precios-extra">
          {TIPOS_EXTRA.map((t) => (
            <li key={t}>
              <span className="baldosa-extra-icono">
                <Icono nombre={ICONO_EXTRA[t]} tam={20} />
              </span>
              <span className="lista-precios-extra-nombre">{t === 'otro' ? 'Otra cosa' : ETIQUETA_EXTRA[t]}</span>
              <label className="entrada-euros">
                <input
                  inputMode="decimal"
                  aria-label={`Precio de ${ETIQUETA_EXTRA[t].toLowerCase()}`}
                  value={textos[t]}
                  onChange={(e) => setTextos({ ...textos, [t]: e.target.value })}
                  placeholder="—"
                />
                <span>€</span>
              </label>
            </li>
          ))}
        </ul>
        {mal && <p className="pie-error pequeno">Escribe solo el número, por ejemplo 60 o 59,90.</p>}
      </div>
    </Modal>
  );
}

/** Lo que se cobra de más, en una línea, para la tarjeta del cliente. */
export function ResumenExtrasCorto({ clienteId, onClick }: { clienteId: string; onClick?: () => void }) {
  const { resumen: r } = useExtrasCliente(clienteId);
  if (r.nPorCobrar === 0 && r.nSinPrecio === 0) return null;
  const n = r.nPorCobrar + r.nSinPrecio;
  const contenido = (
    <>
      <Icono nombre="estrella" tam={15} />
      {n === 1 ? '1 extra por cobrar' : `${n} extras por cobrar`}
      {r.porCobrar > 0 && <b>{formatoEuros(r.porCobrar)}</b>}
    </>
  );
  return onClick ? (
    <button type="button" className="chip-extras" onClick={onClick}>
      {contenido}
    </button>
  ) : (
    <span className="chip-extras">{contenido}</span>
  );
}

// ---------- En la ficha de una pieza ----------

/** «Es contenido extra»: la pieza se apunta para cobrarla aparte (o ya lo está). */
export function ExtraDePieza({ pieza }: { pieza: Pieza }) {
  const { datos } = useDatos();
  const [editando, setEditando] = useState<Extra | null>(null);
  const extra = datos.extras.find((x) => x.piezaId === pieza.id);
  const estado = extra ? estadoExtra(extra, datos.cobros) : null;
  return (
    <>
      {extra && estado ? (
        <button type="button" className={`extra-pieza be-${estado}`} onClick={() => setEditando(extra)}>
          <span className="baldosa-extra-icono">
            <Icono nombre="estrella" tam={18} />
          </span>
          <span className="extra-pieza-texto">
            <b>Contenido extra</b>
            <span>
              {estado === 'sin-precio' ? 'Sin precio' : formatoEuros(totalExtra(extra))} · {ETIQUETA_ESTADO_EXTRA[estado]}
            </span>
          </span>
          <Icono nombre="der" tam={18} />
        </button>
      ) : (
        <button type="button" className="extra-pieza extra-pieza-nueva" onClick={() => setEditando(extraDePieza(pieza, datos.ajustes.preciosExtra))}>
          <span className="baldosa-extra-icono">
            <Icono nombre="estrella" tam={18} />
          </span>
          <span className="extra-pieza-texto">
            <b>¿Es contenido extra?</b>
            <span>Apúntala para cobrarla aparte</span>
          </span>
          <Icono nombre="mas" tam={18} />
        </button>
      )}
      {editando && <FormularioExtra extra={editando} onCerrar={() => setEditando(null)} />}
    </>
  );
}

// ---------- En Cobros ----------

/** En la ficha de un cobro hecho con extras: lo que incluye (tocando, al cliente). */
export function ExtrasDelCobro({ cobroId }: { cobroId: string }) {
  const { datos } = useDatos();
  const ir = useIr();
  const extras = datos.extras.filter((x) => x.cobroId === cobroId);
  if (extras.length === 0) return null;
  const cliente = datos.clientes.find((c) => c.id === extras[0].clienteId);
  return (
    <section className="seccion-cobros">
      <div className="seccion-cobros-cabecera">
        <h2>Lo que incluye</h2>
        <span className="tenue pequeno">
          {extras.length === 1 ? '1 extra' : `${extras.length} extras`} · {formatoEuros(extras.reduce((n, x) => n + totalExtra(x), 0))} sin IVA
        </span>
      </div>
      <div className="baldosas-extras">
        {extras.map((x) => (
          <BaldosaExtra
            key={x.id}
            extra={x}
            estado={estadoExtra(x, datos.cobros)}
            que={queEs(x, datos.piezas)}
            onClick={() => cliente && ir(`/clientes/${cliente.id}?vista=extras`)}
          />
        ))}
      </div>
    </section>
  );
}

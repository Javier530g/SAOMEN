import { useState, type CSSProperties } from 'react';
import type { CampoOpcional, EstadoPieza, Pieza, TipoPieza } from '../modelo/tipos';
import { TIPOS_PIEZA } from '../modelo/tipos';
import { CAMPOS, ETIQUETA_TIPO, PLANTILLA_GUION, etiquetaCampo, etiquetaEstado } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Modal, useConfirmar } from '../componentes/Modal';
import { Campo, CampoGrabar, EntradaFechaHora, NumeroPasos, soltarFoco, TextoAuto } from '../componentes/comunes';
import { EnlacesDelTexto } from '../componentes/Enlaces';
import { Icono, ICONO_ESTADO, ICONO_TIPO } from '../componentes/Icono';
import { LecturaGuion } from '../componentes/LecturaGuion';
import { useAviso } from '../componentes/Avisos';
import { fechaLarga } from '../logica/fechas';
import { cambiosGrabar, conEstado, conFecha, estadoAlMenos, estadosDe, nuevaPieza, ordenarPiezas, seGraba, tituloVisible } from '../logica/piezas';
import { copiarTexto } from '../logica/util';
import { CampoResponsable } from '../componentes/Equipo';
import { ExtraDePieza } from './Extras';

const LIMITE_COPY = 2200; // límite de caracteres de Instagram

/**
 * Ficha completa de una pieza. Solo muestra los campos activos en Ajustes
 * para su tipo. Se guarda sola al escribir; «Guardar» cierra con lo que
 * quede a medias.
 */
export function FichaPieza() {
  const { datos, acciones } = useDatos();
  const { piezaAbierta, abrirPieza, moverPieza } = useTrabajo();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const [leyendo, setLeyendo] = useState(false);

  const p = datos.piezas.find((x) => x.id === piezaAbierta);
  if (!p) return null;
  const cliente = datos.clientes.find((c) => c.id === p.clienteId);
  const activos = datos.ajustes.camposActivos[p.tipo];
  const ve = (c: CampoOpcional) => activos.includes(c);
  const set = (cambios: Partial<Pieza>) => acciones.guardarPieza({ ...p, ...cambios });
  const cerrar = () => abrirPieza(null);
  // Lo que quede a medias se guarda en esta pieza antes de pasar a otra.
  const ir = (id: string) => {
    soltarFoco();
    abrirPieza(id);
  };

  // Anterior / siguiente del mismo cliente y mes, para ir rellenando seguido.
  const hermanas = ordenarPiezas(datos.piezas.filter((x) => x.clienteId === p.clienteId && x.mes === p.mes));
  const i = hermanas.findIndex((x) => x.id === p.id);
  const anterior = hermanas[i - 1];
  const siguiente = hermanas[i + 1];

  async function eliminar() {
    if (!p) return;
    const ok = await confirmar({
      titulo: '¿Eliminar esta pieza?',
      mensaje: `${ETIQUETA_TIPO[p.tipo]} «${tituloVisible(p)}»`,
      aceptar: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    acciones.eliminarPiezas([p.id]);
    cerrar();
    aviso('Pieza eliminada', 'ok', () => acciones.guardarPieza(p));
  }

  function duplicar() {
    if (!p) return;
    const { id: _id, creadoEn: _c, actualizadoEn: _a, ...resto } = p;
    const copia = nuevaPieza({ ...resto, estado: 'pendiente', subidoEn: null, orden: p.orden + 0.5 });
    acciones.guardarPieza(copia);
    abrirPieza(copia.id);
    aviso('Pieza duplicada');
  }

  const pasos = estadosDe(p);
  const alternar = (estado: EstadoPieza, anteriorSiQuita: EstadoPieza) =>
    acciones.guardarPieza(conEstado(p, estadoAlMenos(p, estado) ? anteriorSiQuita : estado));

  return (
    <Modal
      abierto
      lateral
      onCerrar={cerrar}
      pie={
        <button
          className="boton boton-primario"
          onClick={() => {
            soltarFoco();
            cerrar();
            aviso('Cambios guardados');
          }}
        >
          Guardar
        </button>
      }
      titulo={
        <span className="ficha-titulo" style={{ '--color-cliente': cliente?.color } as CSSProperties}>
          <span className="punto-cliente" />
          {cliente?.nombreComercial ?? 'Sin cliente'}
        </span>
      }
      cabecera={
        <>
          <button className="boton-icono" disabled={!anterior} onClick={() => anterior && ir(anterior.id)} aria-label="Pieza anterior" title="Anterior">
            <Icono nombre="izq" />
          </button>
          <button className="boton-icono" disabled={!siguiente} onClick={() => siguiente && ir(siguiente.id)} aria-label="Pieza siguiente" title="Siguiente">
            <Icono nombre="der" />
          </button>
        </>
      }
    >
      <div className="ficha">
        {/* Tipo */}
        <div className="selector-tipo-ficha" role="radiogroup" aria-label="Tipo">
          {TIPOS_PIEZA.map((t: TipoPieza) => (
            <button
              key={t}
              role="radio"
              aria-checked={p.tipo === t}
              className={p.tipo === t ? 'activo' : ''}
              // Si ya estaba grabada y pasa a historia o reel, es que se graba.
              onClick={() =>
                set(
                  p.estado !== 'grabado'
                    ? { tipo: t }
                    : t === 'historia'
                      ? { tipo: t, grabar: true }
                      : t === 'reel'
                        ? { tipo: t, noSeGraba: false }
                        : { tipo: t },
                )
              }
            >
              <Icono nombre={ICONO_TIPO[t]} tam={18} />
              {ETIQUETA_TIPO[t]}
            </button>
          ))}
        </div>

        <TextoAuto
          className="ficha-input-titulo"
          value={p.titulo}
          onChange={(e) => set({ titulo: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          placeholder={`Título del ${ETIQUETA_TIPO[p.tipo].toLowerCase()}`}
          aria-label="Título"
        />

        {/* Botones rápidos */}
        <div className="botones-rapidos">
          {pasos.includes('grabado') ? (
            <button className={`boton-rapido ${estadoAlMenos(p, 'grabado') ? 'hecho estado-grabado' : ''}`} onClick={() => alternar('grabado', 'pendiente')}>
              <Icono nombre={estadoAlMenos(p, 'grabado') ? 'check' : 'camara'} />
              {etiquetaEstado('grabado', p.tipo)}
            </button>
          ) : (
            <button className={`boton-rapido ${estadoAlMenos(p, 'editado') ? 'hecho estado-editado' : ''}`} onClick={() => alternar('editado', 'pendiente')}>
              <Icono nombre={estadoAlMenos(p, 'editado') ? 'check' : ICONO_ESTADO.editado} />
              {etiquetaEstado('editado', p.tipo)}
            </button>
          )}
          {pasos.includes('programado') && (
            <button
              className={`boton-rapido ${p.estado === 'programado' ? 'hecho estado-programado' : ''}`}
              onClick={() => acciones.guardarPieza(conEstado(p, p.estado === 'programado' ? 'editado' : 'programado'))}
            >
              <Icono nombre={p.estado === 'programado' ? 'check' : 'programado'} />
              Programado
            </button>
          )}
          <button className={`boton-rapido ${p.estado === 'subido' ? 'hecho estado-subido' : ''}`} onClick={() => alternar('subido', 'editado')}>
            <Icono nombre={p.estado === 'subido' ? 'check' : 'subir'} />
            Subido
          </button>
        </div>

        {/* Estado completo */}
        <div className="pasos-estado" role="radiogroup" aria-label="Estado">
          {pasos.map((e) => (
            <button
              key={e}
              role="radio"
              aria-checked={p.estado === e}
              className={`paso ${estadoAlMenos(p, e) ? `paso-hecho estado-${e}` : ''} ${p.estado === e ? 'paso-actual' : ''}`}
              onClick={() => acciones.guardarPieza(conEstado(p, e))}
            >
              <Icono nombre={ICONO_ESTADO[e]} tam={16} />
              <span>{etiquetaEstado(e, p.tipo)}</span>
            </button>
          ))}
        </div>

        <div className="formulario">
          {(p.tipo === 'historia' || p.tipo === 'reel') && (
            <CampoGrabar tipo={p.tipo} valor={seGraba(p)} onCambiar={(si) => set(cambiosGrabar(p, si))} />
          )}
          <CampoResponsable valor={p.responsable} onCambiar={(responsable) => set({ responsable })} />
          <Campo
            etiqueta="Fecha prevista"
            ayuda={
              <span className="fecha-ayuda">
                {p.fecha ? fechaLarga(p.fecha) : 'Sin fecha asignada'}
                <button
                  type="button"
                  className="boton-enlace"
                  onClick={(e) => {
                    e.preventDefault();
                    moverPieza(p.id);
                  }}
                  title="Otro día, correr las siguientes o al mes que viene"
                >
                  <Icono nombre="mover" tam={16} /> Mover
                </button>
              </span>
            }
          >
            <EntradaFechaHora tipo="date" valor={p.fecha} onCambiar={(fecha) => acciones.guardarPieza(conFecha(p, fecha))} />
          </Campo>
          {ve('hora') && (
            <Campo etiqueta={etiquetaCampo('hora', p.tipo)}>
              <EntradaFechaHora tipo="time" valor={p.hora} onCambiar={(hora) => set({ hora })} />
            </Campo>
          )}

          {ve('objetivo') && (
            <Campo etiqueta={etiquetaCampo('objetivo', p.tipo)} ancho="completo">
              <div className="chips-filtro">
                {[...new Set([...datos.ajustes.objetivos, p.objetivo].filter(Boolean))].map((o) => (
                  <button key={o} type="button" className={`chip-filtro ${p.objetivo === o ? 'activo' : ''}`} onClick={() => set({ objetivo: p.objetivo === o ? '' : o })}>
                    {o}
                  </button>
                ))}
              </div>
            </Campo>
          )}

          {ve('contenido') && (
            <Campo etiqueta={etiquetaCampo('contenido', p.tipo)} ancho="completo">
              <TextoAuto value={p.contenido} onChange={(e) => set({ contenido: e.target.value })} placeholder={CAMPOS.contenido.ayuda} />
            </Campo>
          )}

          {ve('guion') && (
            <div className="campo campo-completo">
              <div className="campo-cabecera">
                <span className="campo-etiqueta">{etiquetaCampo('guion', p.tipo)}</span>
                {!p.guion.trim() ? (
                  <button className="boton boton-pequeno" onClick={() => set({ guion: PLANTILLA_GUION })}>
                    Usar plantilla
                  </button>
                ) : (
                  <button className="boton boton-pequeno" onClick={() => setLeyendo(true)}>
                    <Icono nombre="pantalla" tam={16} /> Pantalla completa
                  </button>
                )}
              </div>
              <TextoAuto className="ficha-guion" value={p.guion} onChange={(e) => set({ guion: e.target.value })} aria-label="Guion" placeholder="Gancho, planos, texto en pantalla, cierre…" />
            </div>
          )}

          {ve('copy') && (
            <div className="campo campo-completo">
              <div className="campo-cabecera">
                <span className="campo-etiqueta">{etiquetaCampo('copy', p.tipo)}</span>
                <span className={`contador ${p.copy.length > LIMITE_COPY ? 'texto-retrasada' : ''}`}>
                  {p.copy.length}/{LIMITE_COPY}
                </span>
                {p.copy && (
                  <button
                    className="boton boton-pequeno"
                    onClick={async () => aviso((await copiarTexto(p.copy)) ? 'Copy copiado' : 'No se ha podido copiar', 'ok')}
                  >
                    <Icono nombre="copiar" tam={16} /> Copiar
                  </button>
                )}
              </div>
              <TextoAuto value={p.copy} onChange={(e) => set({ copy: e.target.value })} aria-label="Copy" />
            </div>
          )}

          {ve('musica') && (
            <Campo etiqueta={etiquetaCampo('musica', p.tipo)} ancho="completo">
              <input value={p.musica} onChange={(e) => set({ musica: e.target.value })} placeholder="Canción o audio en tendencia" />
            </Campo>
          )}
          {ve('cantidad') && (
            <Campo etiqueta={etiquetaCampo('cantidad', p.tipo)}>
              <NumeroPasos etiqueta="historias" valor={p.cantidad} min={1} onCambiar={(n) => set({ cantidad: n })} />
            </Campo>
          )}
          {ve('numSlides') && (
            <Campo etiqueta={etiquetaCampo('numSlides', p.tipo)}>
              <NumeroPasos etiqueta="slides" valor={p.numSlides} max={20} onCambiar={(n) => set({ numSlides: n })} />
            </Campo>
          )}
          {ve('enlaceMaterial') && (
            <div className="campo campo-completo">
              <span className="campo-etiqueta">{etiquetaCampo('enlaceMaterial', p.tipo)}</span>
              <input
                type="url"
                inputMode="url"
                value={p.enlaceMaterial}
                onChange={(e) => set({ enlaceMaterial: e.target.value })}
                placeholder="https://drive.google.com/…"
                aria-label={etiquetaCampo('enlaceMaterial', p.tipo)}
              />
              <EnlacesDelTexto texto={p.enlaceMaterial} />
            </div>
          )}
          {ve('notas') && (
            <div className="campo campo-completo">
              <Campo etiqueta={etiquetaCampo('notas', p.tipo)} ancho="completo">
                <TextoAuto value={p.notas} onChange={(e) => set({ notas: e.target.value })} />
              </Campo>
              <EnlacesDelTexto texto={p.notas} />
            </div>
          )}
        </div>

        <ExtraDePieza pieza={p} />

        <div className="ficha-acciones">
          <button className="boton" onClick={() => moverPieza(p.id)}>
            <Icono nombre="mover" tam={18} /> Mover
          </button>
          <button className="boton" onClick={duplicar}>
            <Icono nombre="copiar" tam={18} /> Duplicar
          </button>
          <button className="boton boton-peligro-suave" onClick={eliminar}>
            <Icono nombre="papelera" tam={18} /> Eliminar
          </button>
        </div>
      </div>
      {leyendo && <LecturaGuion pieza={p} onCerrar={() => setLeyendo(false)} />}
    </Modal>
  );
}

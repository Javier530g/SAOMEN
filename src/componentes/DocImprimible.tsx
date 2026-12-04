import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import type { Ajustes, CampoOpcional, Cliente, EstadoMes, Evento, FechaISO, Mes, Pieza } from '../modelo/tipos';
import { ETIQUETA_TIPO } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { DIAS_SEMANA_CORTOS, cuadriculaMes, diaSemana, mesDeFecha, nombreMes, nombreMesCapital, partesFecha } from '../logica/fechas';
import { ordenarPiezas, tituloVisible } from '../logica/piezas';
import { filasGuion, type FilaGuion } from '../logica/guion';
import { Isotipo } from './Isotipo';

/**
 * El PDF del mes para el cliente, con el diseño de la plantilla de Saó:
 * 1. Portada con el calendario del mes (publicaciones en burdeos, historias en azul).
 * 2. Piezas del mes: una ficha por pieza con objetivo, contenido y copy.
 * 3. Guiones (tabla plano / lo que se dice) y recuadros de información
 *    necesaria, preparación previa y grabaciones.
 *
 * Solo se ve al imprimir. Las páginas son A4 fijas; el reparto de fichas y
 * guiones entre páginas se calcula midiendo cada bloque en una capa oculta,
 * así nada queda cortado entre dos hojas.
 */

const MM = 96 / 25.4; // px por milímetro
const MARGEN = 14; // mm, igual que el padding de .doc-pagina
const ALTO_UTIL = (296 - 2 * MARGEN) * MM;
const HUECO = 4 * MM; // gap entre bloques de una página
const FILAS_POR_TROZO = 16;

type Seccion = 'piezas' | 'guiones' | 'extras';
const TITULOS: Record<Seccion, string | null> = { piezas: 'Piezas del mes', guiones: 'Guiones', extras: null };
interface Bloque {
  clave: string;
  seccion: Seccion;
  nodo: ReactNode;
}

const esFeed = (p: Pieza) => p.tipo !== 'historia';
const diaCorto = (f: FechaISO) => `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${partesFecha(f)[2]}`;

export function imprimirDoc() {
  // Carga la letra de la plantilla y deja que se vuelva a medir antes de imprimir.
  const letras = ['italic 500 12pt "Cormorant Garamond"', 'italic 600 12pt "Cormorant Garamond"'];
  Promise.all(letras.map((l) => document.fonts.load(l)))
    .catch(() => undefined)
    .then(() => document.fonts.ready)
    .then(() => requestAnimationFrame(() => requestAnimationFrame(() => window.print())));
}

export function DocImprimible({
  cliente,
  mes,
  piezas,
  eventos,
  estado,
}: {
  cliente: Cliente;
  mes: Mes;
  piezas: Pieza[];
  eventos: Evento[];
  estado: EstadoMes;
}) {
  const { datos } = useDatos();
  const ajustes = datos.ajustes;
  const ordenadas = ordenarPiezas(piezas);
  const grabaciones = eventos.filter((e) => e.tipo === 'grabacion').sort((a, b) => (a.fecha + (a.hora ?? '')).localeCompare(b.fecha + (b.hora ?? '')));
  const cabecera = `${cliente.nombreComercial} · ${nombreMesCapital(mes, false)}`;

  // Bloques que fluyen por las páginas: filas de 3 fichas, guiones y recuadros finales.
  const bloques: Bloque[] = [];
  for (let i = 0; i < ordenadas.length; i += 3) {
    const fila = ordenadas.slice(i, i + 3);
    bloques.push({
      clave: `fila-${i}`,
      seccion: 'piezas',
      nodo: (
        <div className="doc-fila-piezas">
          {fila.map((p) => (
            <FichaPieza key={p.id} p={p} ajustes={ajustes} />
          ))}
        </div>
      ),
    });
  }
  for (const p of ordenadas) {
    if (!ajustes.camposActivos[p.tipo].includes('guion') || !p.guion.trim()) continue;
    // Un guion muy largo se parte en trozos para que ninguno pase de una página.
    const filas = filasGuion(p.guion);
    for (let i = 0; i < filas.length; i += FILAS_POR_TROZO) {
      bloques.push({
        clave: `guion-${p.id}-${i}`,
        seccion: 'guiones',
        nodo: <Guion p={p} mes={mes} filas={filas.slice(i, i + FILAS_POR_TROZO)} sigue={i > 0} />,
      });
    }
  }
  const extras = <Recuadros piezas={ordenadas} grabaciones={grabaciones} />;
  if (hayRecuadros(ordenadas, grabaciones)) bloques.push({ clave: 'extras', seccion: 'extras', nodo: extras });

  const paginas = usePaginacion(bloques);
  const porClave = new Map(bloques.map((b) => [b.clave, b]));

  return (
    <>
      <div className="doc-imprimible" aria-hidden="true">
        <Portada cliente={cliente} mes={mes} piezas={ordenadas} grabaciones={grabaciones} estado={estado} ajustes={ajustes} />
        {paginas.map(({ claves, larga }, i) => (
          <section key={i} className={larga ? 'doc-pagina doc-pagina-larga' : 'doc-pagina'}>
            <CabeceraPagina texto={cabecera} />
            {claves.map((clave, j) => {
              const b = porClave.get(clave)!;
              const titulo = TITULOS[b.seccion];
              const nuevaSeccion = j === 0 || porClave.get(claves[j - 1])!.seccion !== b.seccion;
              return (
                <Fragment key={clave}>
                  {titulo && nuevaSeccion && <h2 className="doc-seccion-titulo">{titulo}</h2>}
                  <div className="doc-bloque">{b.nodo}</div>
                </Fragment>
              );
            })}
          </section>
        ))}
      </div>

      {/* Capa oculta para medir cada bloque con el ancho real de la página */}
      <div className="doc-medir" aria-hidden="true" data-medir>
        <section className="doc-pagina doc-pagina-medida">
          <div data-medida="cab">
            <CabeceraPagina texto={cabecera} />
          </div>
          <h2 className="doc-seccion-titulo" data-medida="titulo">
            Piezas del mes
          </h2>
          {bloques.map((b) => (
            <div key={b.clave} className="doc-bloque" data-bloque={b.clave}>
              {b.nodo}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}

/**
 * Reparte los bloques en páginas según su alto medido. Cada sección empieza
 * página (salvo los recuadros finales, que siguen donde haya sitio).
 */
type Pagina = { claves: string[]; larga: boolean };

function usePaginacion(bloques: Bloque[]): Pagina[] {
  const [paginas, setPaginas] = useState<Pagina[]>(() => [{ claves: bloques.map((b) => b.clave), larga: false }]);
  const [fuentes, setFuentes] = useState(0);
  const anterior = useRef('');

  useEffect(() => {
    const listo = () => setFuentes((n) => n + 1);
    document.fonts.addEventListener('loadingdone', listo);
    return () => document.fonts.removeEventListener('loadingdone', listo);
  }, []);

  useLayoutEffect(() => {
    const capa = document.querySelector<HTMLElement>('[data-medir]');
    if (!capa) return;
    const alto = (sel: string) => capa.querySelector(sel)?.getBoundingClientRect().height ?? 0;
    const cab = alto('[data-medida="cab"]');
    const titulo = alto('[data-medida="titulo"]');

    const res: Pagina[] = [];
    let actual: Pagina = { claves: [], larga: false };
    let usado = cab;
    let seccion: Seccion | null = null;
    const cerrar = () => {
      res.push(actual);
      actual = { claves: [], larga: false };
      usado = cab;
    };
    for (const b of bloques) {
      const cambia = b.seccion !== seccion;
      // Los guiones empiezan siempre en página nueva.
      if (actual.claves.length && cambia && b.seccion === 'guiones') cerrar();
      const bloque = alto(`[data-bloque="${b.clave}"]`);
      const conTitulo = () => (TITULOS[b.seccion] && (cambia || !actual.claves.length) ? HUECO + titulo : 0);
      if (actual.claves.length && usado + HUECO + conTitulo() + bloque > ALTO_UTIL) cerrar();
      usado += HUECO + conTitulo() + bloque;
      // Un bloque que no cabe ni solo (un copy larguísimo) estira su página en vez de cortarse.
      if (usado > ALTO_UTIL) actual.larga = true;
      actual.claves.push(b.clave);
      seccion = b.seccion;
    }
    if (actual.claves.length) res.push(actual);
    const firma = JSON.stringify(res);
    if (firma !== anterior.current) {
      anterior.current = firma;
      setPaginas(res);
    }
  });

  void fuentes;
  return paginas;
}

function CabeceraPagina({ texto }: { texto: string }) {
  return (
    <header className="doc-cab">
      <Isotipo className="doc-logo-peq" />
      <span className="doc-cab-texto">{texto}</span>
    </header>
  );
}

// ---------- 1. Portada con calendario ----------

function Portada({
  cliente,
  mes,
  piezas,
  grabaciones,
  estado,
  ajustes,
}: {
  cliente: Cliente;
  mes: Mes;
  piezas: Pieza[];
  grabaciones: Evento[];
  estado: EstadoMes;
  ajustes: Ajustes;
}) {
  const dias = cuadriculaMes(mes);
  const semanas = Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
  const maxChips = semanas.length > 5 ? 2 : 3;
  const hayInfo = piezas.some((p) => p.necesitaInfo && p.estado !== 'subido');
  const aceptado = estado === 'aceptado';

  return (
    <section className="doc-pagina doc-portada">
      <Isotipo className="doc-logo" />
      <h1 className="doc-cliente">{cliente.nombreComercial}</h1>
      <p className="doc-mes">{nombreMesCapital(mes)}</p>
      <div className="doc-pildoras">
        <span className={`doc-pildora ${aceptado ? '' : 'llena'}`}>Borrador</span>
        <span className={`doc-pildora ${aceptado ? 'llena' : ''}`}>Aceptado</span>
        {hayInfo && <span className="doc-pildora doc-pildora-info">Información necesaria</span>}
      </div>

      <div className="doc-calendario" style={{ gridTemplateRows: `auto repeat(${semanas.length}, 1fr)` }}>
        <span />
        {DIAS_SEMANA_CORTOS.map((d) => (
          <span key={d} className="doc-cal-cabecera">
            {d}
          </span>
        ))}
        {semanas.map((semana, i) => (
          <Semana
            key={semana[0]}
            numero={i + 1}
            dias={semana}
            mes={mes}
            piezas={piezas}
            grabaciones={grabaciones}
            maxChips={maxChips}
            ajustes={ajustes}
          />
        ))}
      </div>

      <div className="doc-leyenda">
        <span>
          <i className="doc-muestra feed" /> Publicación
        </span>
        <span>
          <i className="doc-muestra historia" /> Historia
        </span>
        {grabaciones.length > 0 && (
          <span>
            <i className="doc-muestra evento" /> Grabación
          </span>
        )}
        {hayInfo && (
          <span>
            <i className="doc-muestra info" /> Información necesaria
          </span>
        )}
      </div>
    </section>
  );
}

function Semana({
  numero,
  dias,
  mes,
  piezas,
  grabaciones,
  maxChips,
  ajustes,
}: {
  numero: number;
  dias: FechaISO[];
  mes: Mes;
  piezas: Pieza[];
  grabaciones: Evento[];
  maxChips: number;
  ajustes: Ajustes;
}) {
  return (
    <>
      <span className="doc-cal-semana">S{numero}</span>
      {dias.map((f) => {
        const dentro = mesDeFecha(f) === mes;
        const finde = diaSemana(f) >= 5;
        const chips: ReactNode[] = dentro
          ? [
              ...grabaciones
                .filter((e) => e.fecha === f)
                .map((e) => (
                  <div key={e.id} className="doc-chip evento">
                    <span className="doc-chip-tipo">Grabación</span>
                    {e.hora && <span className="doc-chip-obj">{e.hora}</span>}
                  </div>
                )),
              ...piezas
                .filter((p) => p.fecha === f)
                .map((p) => (
                  <div key={p.id} className={`doc-chip ${esFeed(p) ? 'feed' : 'historia'} ${p.necesitaInfo ? 'info' : ''}`}>
                    <span className="doc-chip-tipo">{ETIQUETA_TIPO[p.tipo]}</span>
                    {ajustes.camposActivos[p.tipo].includes('objetivo') && p.objetivo && (
                      <span className="doc-chip-obj">{p.objetivo}</span>
                    )}
                  </div>
                )),
            ]
          : [];
        const sobran = chips.length - maxChips;
        return (
          <div key={f} className={`doc-cal-celda ${finde ? 'finde' : ''} ${dentro ? '' : 'fuera'}`}>
            {dentro && <span className="doc-cal-num">{partesFecha(f)[2]}</span>}
            {chips.slice(0, sobran > 0 ? maxChips - 1 : maxChips)}
            {sobran > 0 && <span className="doc-chip-mas">+{sobran + 1} más</span>}
          </div>
        );
      })}
    </>
  );
}

// ---------- 2. Fichas de las piezas ----------

function FichaPieza({ p, ajustes }: { p: Pieza; ajustes: Ajustes }) {
  const ve = (c: CampoOpcional) => ajustes.camposActivos[p.tipo].includes(c);
  return (
    <article className={`doc-ficha ${esFeed(p) ? 'feed' : 'historia'}`}>
      <header className="doc-ficha-cab">
        <span className="doc-ficha-dia">
          {p.fecha ? diaCorto(p.fecha) : 'Sin día'}
          {p.hora && ` · ${p.hora}`}
        </span>
        <span className={`doc-tipo ${esFeed(p) ? 'feed' : 'historia'}`}>{ETIQUETA_TIPO[p.tipo]}</span>
      </header>
      {ve('objetivo') && p.objetivo && <p className="doc-ficha-obj">{p.objetivo}</p>}
      {p.titulo.trim() && <h3 className="doc-ficha-titulo">{p.titulo}</h3>}
      {ve('contenido') && p.contenido.trim() && (
        <>
          <span className="doc-etiqueta">Contenido</span>
          <p className="doc-texto">{p.contenido}</p>
        </>
      )}
      {ve('copy') && p.copy.trim() && (
        <>
          <span className="doc-etiqueta">Copy</span>
          <p className="doc-texto">{p.copy}</p>
        </>
      )}
      {p.necesitaInfo && p.estado !== 'subido' && <span className="doc-ficha-info">Información necesaria</span>}
    </article>
  );
}

// ---------- 3. Guiones y recuadros ----------

function Guion({ p, mes, filas, sigue }: { p: Pieza; mes: Mes; filas: FilaGuion[]; sigue: boolean }) {
  const cuando = p.fecha ? `día ${partesFecha(p.fecha)[2]} de ${nombreMes(mesDeFecha(p.fecha), false)}` : `sin día · ${nombreMes(mes, false)}`;
  return (
    <article className="doc-guion">
      <header className="doc-guion-cab">
        <span className="doc-tipo feed">{ETIQUETA_TIPO[p.tipo]}</span>
        <span className="doc-guion-titulo">
          {tituloVisible(p)} · {cuando}
          {sigue && ' (continuación)'}
        </span>
      </header>
      <table className="doc-guion-tabla">
        <thead>
          <tr>
            <th>Plano</th>
            <th>Lo que se dice o sale en cámara</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) =>
            'seccion' in f ? (
              <tr key={i} className="doc-guion-seccion">
                <td colSpan={2}>{f.seccion}</td>
              </tr>
            ) : (
              <tr key={i}>
                <td>{f.plano}</td>
                <td>{f.texto}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </article>
  );
}

const pendientes = (piezas: Pieza[], campo: 'necesitaInfo' | 'preparacionPrevia') =>
  piezas.filter((p) => p[campo] && p.estado !== 'subido');

function hayRecuadros(piezas: Pieza[], grabaciones: Evento[]) {
  return pendientes(piezas, 'necesitaInfo').length + pendientes(piezas, 'preparacionPrevia').length + grabaciones.length > 0;
}

function Recuadros({ piezas, grabaciones }: { piezas: Pieza[]; grabaciones: Evento[] }) {
  const info = pendientes(piezas, 'necesitaInfo');
  const prep = pendientes(piezas, 'preparacionPrevia');
  const linea = (p: Pieza) => (
    <li key={p.id}>
      <b>{p.fecha ? diaCorto(p.fecha) : 'Sin día'}</b> · {tituloVisible(p)}
    </li>
  );
  return (
    <div className="doc-recuadros">
      {info.length > 0 && (
        <div className="doc-recuadro oscuro">
          <h4>Información necesaria</h4>
          <ul>{info.map(linea)}</ul>
        </div>
      )}
      {prep.length > 0 && (
        <div className="doc-recuadro">
          <h4>Preparación previa</h4>
          <ul>{prep.map(linea)}</ul>
        </div>
      )}
      {grabaciones.length > 0 && (
        <div className="doc-recuadro">
          <h4>Grabaciones y fotos</h4>
          <ul>
            {grabaciones.map((e) => (
              <li key={e.id}>
                <b>
                  {diaCorto(e.fecha)}
                  {e.hora && ` · ${e.hora}`}
                </b>{' '}
                · {e.titulo}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FechaISO, Hora, Id, Mes } from '../modelo/tipos';
import { ETIQUETA_TIPO, ETIQUETA_TIPO_EVENTO } from '../modelo/catalogo';
import { useDatos, useMesesListos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { cuadriculaMes, DIAS_SEMANA_CORTOS, fechaLarga, hoyISO, mesActual, mesDeFecha, nombreMesCapital, partesFecha, sumarMeses } from '../logica/fechas';
import { nuevaPieza } from '../logica/piezas';
import { nuevoId } from '../logica/util';
import { Modal } from './Modal';
import { Campo, CampoGrabar, EntradaFechaHora } from './comunes';
import { Icono } from './Icono';
import { esDeAgenda, SelectorQue, TITULO_AGENDA, type Que } from './SelectorQue';
import { useAviso } from './Avisos';
import { useAvisoChoque } from './MoverPieza';
import { conTecladoFisico } from './useMedia';
import { useDeslizarAlCambiar } from './animaciones';

/**
 * Añadir algo: primero el cliente y luego el día, cada uno a pantalla
 * completa; después la ficha rápida con los dos ya elegidos. Se salta lo que
 * ya se sabe (el cliente en su mes, el día si se añade desde el calendario).
 */
export function Anadir({
  fecha,
  clienteFijo,
  mesInicial,
  tarea = false,
  onCerrar,
}: {
  fecha?: FechaISO;
  clienteFijo?: Id;
  mesInicial?: Mes;
  /** Empieza como grabación (al programarla desde el aviso de Hoy). */
  tarea?: boolean;
  onCerrar: () => void;
}) {
  const [clienteId, setClienteId] = useState<Id | ''>(clienteFijo ?? '');
  const [dia, setDia] = useState<FechaISO | undefined>(fecha);
  const [paso, setPaso] = useState<'cliente' | 'dia' | 'ficha'>(clienteFijo ? (fecha ? 'ficha' : 'dia') : 'cliente');
  // Cada paso entra deslizándose: desde la derecha al avanzar y desde la
  // izquierda al volver (estilos en componentes.css, «Pasos al añadir»).
  const irA = (p: typeof paso, sentido: 'adelante' | 'atras') => {
    document.documentElement.dataset.paso = sentido;
    setPaso(p);
  };
  useEffect(() => () => void delete document.documentElement.dataset.paso, []);

  if (paso === 'cliente')
    return (
      <ElegirCliente
        onCerrar={onCerrar}
        onElegir={(id) => {
          setClienteId(id);
          irA(fecha ? 'ficha' : 'dia', 'adelante');
        }}
      />
    );
  if (paso === 'dia' || !dia)
    return (
      <ElegirDia
        clienteId={clienteId}
        mesInicial={mesInicial ?? mesActual()}
        onCerrar={onCerrar}
        onAtras={clienteFijo ? undefined : () => irA('cliente', 'atras')}
        onElegir={(f) => {
          setDia(f);
          irA('ficha', 'adelante');
        }}
      />
    );
  return (
    <AltaRapida
      fecha={dia}
      clienteInicial={clienteId}
      clienteFijo={clienteFijo}
      tarea={tarea}
      // Si antes ha habido pasos (cliente o día, a pantalla completa), también:
      // así no se vuelve a ver la pantalla de detrás entre medias.
      completa={!(clienteFijo && fecha)}
      onCerrar={onCerrar}
      onAtras={!fecha ? () => irA('dia', 'atras') : !clienteFijo ? () => irA('cliente', 'atras') : undefined}
    />
  );
}

function ElegirCliente({ onElegir, onCerrar }: { onElegir: (id: Id | '') => void; onCerrar: () => void }) {
  const { datos } = useDatos();
  const activos = datos.clientes.filter((c) => c.activo).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es'));
  return (
    <Modal abierto completa titulo="¿Para qué cliente?" onCerrar={onCerrar}>
      <div className="elegir-lista">
        {activos.map((c) => (
          <button key={c.id} className="elegir-cliente" onClick={() => onElegir(c.id)}>
            <span className="elegir-color" style={{ background: c.color }} />
            <span className="elegir-texto">
              <b>{c.nombreComercial}</b>
              {c.sector && <span className="tenue">{c.sector}</span>}
            </span>
            <Icono nombre="der" tam={18} />
          </button>
        ))}
        <button className="elegir-cliente elegir-sin" onClick={() => onElegir('')}>
          <span className="elegir-color" />
          <span className="elegir-texto">
            <b>Sin cliente</b>
            <span className="tenue">Tarea general del estudio</span>
          </span>
          <Icono nombre="der" tam={18} />
        </button>
      </div>
    </Modal>
  );
}

/** Calendario a pantalla completa para tocar un día. */
export function ElegirDia({
  clienteId,
  mesInicial,
  titulo = '¿Qué día?',
  pie,
  onElegir,
  onAtras,
  onCerrar,
}: {
  clienteId: Id | '';
  mesInicial: Mes;
  titulo?: string;
  pie?: ReactNode;
  onElegir: (f: FechaISO) => void;
  onAtras?: () => void;
  onCerrar: () => void;
}) {
  const { datos } = useDatos();
  const [mes, setMes] = useState(mesInicial);
  const rejilla = useRef<HTMLDivElement>(null);
  useDeslizarAlCambiar(rejilla, mes);
  useMesesListos(mes); // para ver los puntos también en meses antiguos
  const hoy = hoyISO();
  const cliente = datos.clientes.find((c) => c.id === clienteId);
  // Lo que ya tiene ese cliente cada día, para ver los huecos libres.
  const ocupados = useMemo(() => {
    const n = new Map<FechaISO, number>();
    const suma = (f: FechaISO | null) => f && n.set(f, (n.get(f) ?? 0) + 1);
    for (const p of datos.piezas) if (p.clienteId === clienteId) suma(p.fecha);
    for (const e of datos.eventos) if ((e.clienteId ?? '') === clienteId) suma(e.fecha);
    return n;
  }, [datos.piezas, datos.eventos, clienteId]);

  return (
    <Modal
      abierto
      completa
      titulo={
        <>
          {titulo}
          {cliente && <span className="tenue elegir-subtitulo"> · {cliente.nombreComercial}</span>}
        </>
      }
      onCerrar={onCerrar}
      onAtras={onAtras}
      pie={pie}
    >
      <div className="elegir-dia">
        <div className="elegir-mes">
          <button className="boton-icono" onClick={() => setMes(sumarMeses(mes, -1))} aria-label="Mes anterior">
            <Icono nombre="izq" />
          </button>
          <b>{nombreMesCapital(mes)}</b>
          <button className="boton-icono" onClick={() => setMes(sumarMeses(mes, 1))} aria-label="Mes siguiente">
            <Icono nombre="der" />
          </button>
        </div>
        <div ref={rejilla} className="elegir-rejilla">
          {DIAS_SEMANA_CORTOS.map((d) => (
            <span key={d} className="elegir-semana">
              {d}
            </span>
          ))}
          {cuadriculaMes(mes).map((f) => {
            const n = ocupados.get(f) ?? 0;
            return (
              <button
                key={f}
                className={`elegir-celda ${mesDeFecha(f) !== mes ? 'fuera' : ''} ${f === hoy ? 'hoy' : ''} ${f < hoy ? 'pasado' : ''}`}
                onClick={() => onElegir(f)}
                aria-label={`${fechaLarga(f)}${n ? `, ${n} ya` : ''}`}
              >
                {partesFecha(f)[2]}
                {n > 0 && (
                  <span className="elegir-puntos" style={cliente ? { color: cliente.color } : undefined}>
                    {'•'.repeat(Math.min(n, 3))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

/**
 * Ficha rápida: qué es (reel, historia…, o algo de la agenda) y un título. Lo
 * demás se completa después.
 */
function AltaRapida({
  fecha,
  clienteInicial,
  clienteFijo,
  tarea,
  completa = false,
  onCerrar,
  onAtras,
}: {
  fecha: FechaISO;
  clienteInicial: Id | '';
  clienteFijo?: Id;
  tarea?: boolean;
  /** A pantalla completa, como los pasos de antes (cliente, día). */
  completa?: boolean;
  onCerrar: () => void;
  onAtras?: () => void;
}) {
  const { datos, acciones } = useDatos();
  const { abrirPieza } = useTrabajo();
  const aviso = useAviso();
  const avisarChoque = useAvisoChoque();
  const activos = datos.clientes.filter((c) => c.activo).sort((a, b) => a.nombreComercial.localeCompare(b.nombreComercial, 'es'));
  // Sin cliente solo puede ser algo de la agenda (grabación, reunión…).
  const [que, setQue] = useState<Que>(clienteInicial && !tarea ? 'reel' : 'grabacion');
  const [clienteId, setClienteId] = useState<Id>(clienteInicial);
  const [titulo, setTitulo] = useState(tarea ? 'Grabación' : '');
  const [dia, setDia] = useState<FechaISO>(fecha);
  const [hora, setHora] = useState<Hora | ''>('');
  // Si se graba: lo elegido o, si no se ha tocado, lo normal del tipo (reels sí, historias no).
  const [grabarElegido, setGrabarElegido] = useState<boolean | null>(null);
  const grabar = grabarElegido ?? que === 'reel';

  const esTarea = esDeAgenda(que);
  // Las de la agenda, sin título, se llaman como su tipo; «Otro» necesita decir qué es.
  const puedeGuardar = !!dia && (que === 'otro' ? titulo.trim() !== '' : esTarea || !!clienteId);

  const responsableCliente = datos.clientes.find((c) => c.id === clienteId)?.responsable ?? null;

  function guardar(abrir: boolean) {
    if (!puedeGuardar) return;
    if (esDeAgenda(que)) {
      const tipo = que;
      acciones.guardarEvento({
        id: nuevoId(),
        clienteId: clienteId || null,
        tipo,
        titulo: titulo.trim() || ETIQUETA_TIPO_EVENTO[tipo],
        fecha: dia,
        hora: hora || null,
        hecho: false,
        grabadas: [],
        responsable: responsableCliente,
        notas: '',
      });
      aviso(`${ETIQUETA_TIPO_EVENTO[tipo]} añadida`);
    } else {
      const p = nuevaPieza({
        clienteId,
        tipo: que,
        mes: mesDeFecha(dia),
        fecha: dia,
        hora: hora || null,
        titulo: titulo.trim(),
        grabar: que === 'historia' && grabar,
        noSeGraba: que === 'reel' && !grabar,
        responsable: responsableCliente,
        orden: Date.now(),
      });
      acciones.guardarPieza(p);
      if (abrir) abrirPieza(p.id);
      if (!avisarChoque(p) && !abrir) aviso(`${ETIQUETA_TIPO[que]} añadido`);
    }
    onCerrar();
  }

  return (
    <Modal
      abierto
      completa={completa}
      titulo={`Añadir · ${dia ? fechaLarga(dia) : ''}`}
      onCerrar={onCerrar}
      onAtras={onAtras}
      ancho={520}
      pie={
        <>
          {!esTarea && (
            <button className="boton" disabled={!puedeGuardar} onClick={() => guardar(true)}>
              Añadir y completar
            </button>
          )}
          <button className="boton boton-primario" disabled={!puedeGuardar} onClick={() => guardar(false)}>
            Añadir
          </button>
        </>
      }
    >
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          guardar(false);
        }}
      >
        <div className="campo campo-completo">
          <span className="campo-etiqueta">¿Qué es?</span>
          <SelectorQue
            valor={que}
            onCambiar={(q) => {
              setQue(q);
              setGrabarElegido(null);
            }}
          />
        </div>
        {!clienteFijo && (
          <Campo etiqueta={esTarea ? 'Cliente (opcional)' : 'Cliente'} ancho="completo">
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              {esTarea && <option value="">{que === 'reunion' ? 'Sin cliente (interna)' : 'Sin cliente'}</option>}
              {activos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombreComercial}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <Campo etiqueta={esTarea ? TITULO_AGENDA[que].etiqueta : 'Título'} ancho="completo">
          <input
            autoFocus={conTecladoFisico()}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder={esTarea ? TITULO_AGENDA[que].ejemplo : 'Novedades de Navidad'}
          />
        </Campo>
        {(que === 'historia' || que === 'reel') && <CampoGrabar tipo={que} valor={grabar} onCambiar={setGrabarElegido} />}
        <Campo etiqueta="Fecha">
          <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} required />
        </Campo>
        <Campo etiqueta="Hora (opcional)">
          <EntradaFechaHora tipo="time" valor={hora} onCambiar={(h) => setHora(h ?? '')} />
        </Campo>
        <button type="submit" hidden />
      </form>
      {activos.length === 0 && !esTarea && (
        <p className="tenue">Primero crea un cliente en la pantalla Clientes.</p>
      )}
    </Modal>
  );
}

import { useState } from 'react';
import { Atras } from '../estado/Navegacion';
import type { Plan } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Campo, NumeroPasos, Vacio } from '../componentes/comunes';
import { Icono, type NombreIcono } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { cantidadesDelMes } from '../logica/piezas';
import { nombreMes, semanasDelMes } from '../logica/fechas';
import { conTecladoFisico } from '../componentes/useMedia';
import { nuevoId } from '../logica/util';

const CANTIDADES: { clave: keyof Plan['incluye']; etiqueta: string; singular: string; ayuda?: string; icono: NombreIcono }[] = [
  { clave: 'publicaciones', etiqueta: 'Publicaciones', singular: 'publicación', ayuda: 'Reel, carrusel o publicación', icono: 'reel' },
  { clave: 'historias', etiqueta: 'Historias', singular: 'historia', icono: 'historia' },
];

export function PantallaPlanes() {
  const { datos, acciones } = useDatos();
  const { mes } = useTrabajo();
  const confirmar = useConfirmar();
  const aviso = useAviso();
  const [editando, setEditando] = useState<Plan | null>(null);

  const nuevo = (): Plan => ({
    id: nuevoId(),
    nombre: '',
    descripcion: '',
    periodo: 'semana',
    incluye: { publicaciones: 1, historias: 2 },
    precio: null,
  });

  async function eliminar(p: Plan) {
    const usan = datos.clientes.filter((c) => c.planId === p.id);
    if (usan.length > 0) {
      await confirmar({
        titulo: 'No se puede eliminar',
        mensaje: (
          <>
            El plan <b>{p.nombre}</b> lo usan: {usan.map((c) => c.nombreComercial).join(', ')}.
            <br />
            Cambia antes el plan de esos clientes.
          </>
        ),
        aceptar: 'Entendido',
      });
      return;
    }
    const ok = await confirmar({ titulo: `¿Eliminar el plan ${p.nombre}?`, aceptar: 'Eliminar', peligro: true });
    if (ok) {
      acciones.eliminarPlan(p.id);
      aviso('Plan eliminado', 'ok', () => acciones.guardarPlan(p));
    }
  }

  return (
    <div className="pantalla">
      <header className="cabecera">
        <Atras />
        <h1>Planes</h1>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setEditando(nuevo())}>
            <Icono nombre="mas" /> Nuevo plan
          </button>
        </div>
      </header>

      {datos.planes.length === 0 ? (
        <Vacio titulo="No hay planes" icono="planes" />
      ) : (
        <div className="rejilla-tarjetas">
          {datos.planes.map((p) => {
            const clientes = datos.clientes.filter((c) => c.planId === p.id && c.activo).length;
            const enMes = cantidadesDelMes(p, mes);
            const totalMes = enMes.publicaciones + enMes.historias;
            return (
              <article key={p.id} className="tarjeta tarjeta-plan" onClick={() => setEditando(p)}>
                <div className="tarjeta-plan-cabecera">
                  <div>
                    <h2>{p.nombre}</h2>
                    {p.descripcion && <p className="tenue">{p.descripcion}</p>}
                  </div>
                  <Menu
                    opciones={[
                      { texto: 'Editar', icono: 'editar', alPulsar: () => setEditando(p) },
                      {
                        texto: 'Duplicar',
                        icono: 'copiar',
                        alPulsar: () => setEditando({ ...p, id: nuevoId(), nombre: `${p.nombre} (copia)` }),
                      },
                      { texto: 'Eliminar', icono: 'papelera', peligro: true, alPulsar: () => eliminar(p) },
                    ]}
                  />
                </div>
                <ul className="plan-incluye">
                  {CANTIDADES.filter((c) => p.incluye[c.clave] > 0).map((c) => (
                    <li key={c.clave}>
                      <Icono nombre={c.icono} tam={18} />
                      <b>{p.incluye[c.clave]}</b> {p.incluye[c.clave] === 1 ? c.singular : c.etiqueta.toLowerCase()}
                    </li>
                  ))}
                  <li className="tenue">por {p.periodo}</li>
                </ul>
                <p className="tenue pequeno">
                  {totalMes} piezas en {nombreMes(mes)} · {clientes} {clientes === 1 ? 'cliente' : 'clientes'}
                </p>
              </article>
            );
          })}
        </div>
      )}
      <FormularioPlan plan={editando} onCerrar={() => setEditando(null)} />
    </div>
  );
}

/** «En diciembre (5 semanas): 10 publicaciones y 10 historias». */
function resumenMes(p: Plan, mes: string) {
  const { publicaciones: n, historias: h } = cantidadesDelMes(p, mes);
  const semanas = p.periodo === 'semana' ? ` (${semanasDelMes(mes).length} semanas)` : '';
  return `En ${nombreMes(mes, false)}${semanas}: ${n} ${n === 1 ? 'publicación' : 'publicaciones'} y ${h} ${h === 1 ? 'historia' : 'historias'}.`;
}

function FormularioPlan({ plan, onCerrar }: { plan: Plan | null; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const { mes } = useTrabajo();
  const [p, setP] = useState<Plan | null>(plan);
  const [previo, setPrevio] = useState(plan);
  if (plan !== previo) {
    setPrevio(plan);
    setP(plan);
  }
  if (!p) return null;
  const esNuevo = !datos.planes.some((x) => x.id === p.id);

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!p || !p.nombre.trim()) return;
    acciones.guardarPlan({ ...p, nombre: p.nombre.trim() });
    onCerrar();
  }

  return (
    <Modal
      abierto
      titulo={esNuevo ? 'Nuevo plan' : `Editar plan ${plan?.nombre}`}
      onCerrar={onCerrar}
      ancho={520}
      pie={
        <>
          <button className="boton" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="boton boton-primario" type="submit" form="form-plan" disabled={!p.nombre.trim()}>
            Guardar
          </button>
        </>
      }
    >
      <form id="form-plan" className="formulario" onSubmit={guardar}>
        <Campo etiqueta="Nombre *">
          <input autoFocus={conTecladoFisico()} value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })} required />
        </Campo>
        <Campo etiqueta="Descripción">
          <input value={p.descripcion} onChange={(e) => setP({ ...p, descripcion: e.target.value })} />
        </Campo>
        {plan?.periodo === 'mes' && (
        <div className="campo campo-completo">
          <span className="campo-etiqueta">Las cantidades son</span>
          <div className="segmentado">
            <button type="button" className={p.periodo === 'semana' ? 'activo' : ''} onClick={() => setP({ ...p, periodo: 'semana' })}>
              Por semana
            </button>
            <button type="button" className={p.periodo === 'mes' ? 'activo' : ''} onClick={() => setP({ ...p, periodo: 'mes' })}>
              Por mes
            </button>
          </div>
        </div>
        )}
        <div className="campo-completo lista-cantidades">
          {p.periodo === 'semana' && <span className="campo-etiqueta">Cada semana</span>}
          {CANTIDADES.map((c) => (
            <div key={c.clave} className="fila-cantidad">
              <span className="fila-cantidad-texto">
                <Icono nombre={c.icono} />
                <span>
                  {c.etiqueta}
                  {c.ayuda && <small className="tenue">{c.ayuda}</small>}
                </span>
              </span>
              <NumeroPasos
                etiqueta={c.etiqueta}
                valor={p.incluye[c.clave]}
                onCambiar={(n) => setP({ ...p, incluye: { ...p.incluye, [c.clave]: n } })}
              />
            </div>
          ))}
        </div>
        <p className="tenue campo-completo">{resumenMes(p, mes)}</p>
      </form>
    </Modal>
  );
}

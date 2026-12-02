import { useState } from 'react';
import type { Plan } from '../modelo/tipos';
import { TIPOS_PIEZA } from '../modelo/tipos';
import { ETIQUETA_TIPO_PLURAL } from '../modelo/catalogo';
import { useDatos } from '../estado/DatosProvider';
import { useTrabajo } from '../estado/Trabajo';
import { Campo, NumeroPasos, Vacio, resumenPlan } from '../componentes/comunes';
import { Icono, ICONO_TIPO } from '../componentes/Icono';
import { Menu } from '../componentes/Menu';
import { Modal, useConfirmar } from '../componentes/Modal';
import { useAviso } from '../componentes/Avisos';
import { cantidadesDelMes } from '../logica/piezas';
import { nombreMes } from '../logica/fechas';
import { nuevoId } from '../logica/util';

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
    incluye: { reel: 1, historia: 2, carrusel: 0, post: 0 },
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
        <h1>Planes</h1>
        <div className="cabecera-acciones">
          <button className="boton boton-primario" onClick={() => setEditando(nuevo())}>
            <Icono nombre="mas" /> Nuevo plan
          </button>
        </div>
      </header>
      <p className="tenue intro">
        Lo que incluye cada plan. Al generar el mes de un cliente se crean estas piezas repartidas en el calendario.
      </p>

      {datos.planes.length === 0 ? (
        <Vacio titulo="No hay planes" icono="planes" />
      ) : (
        <div className="rejilla-tarjetas">
          {datos.planes.map((p) => {
            const clientes = datos.clientes.filter((c) => c.planId === p.id && c.activo).length;
            const enMes = cantidadesDelMes(p, mes);
            const totalMes = TIPOS_PIEZA.reduce((s, t) => s + enMes[t], 0);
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
                  {TIPOS_PIEZA.filter((t) => p.incluye[t] > 0).map((t) => (
                    <li key={t}>
                      <Icono nombre={ICONO_TIPO[t]} tam={18} />
                      <b>{p.incluye[t]}</b> {ETIQUETA_TIPO_PLURAL[t].toLowerCase()}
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

function FormularioPlan({ plan, onCerrar }: { plan: Plan | null; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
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
          <input autoFocus value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })} required />
        </Campo>
        <Campo etiqueta="Descripción">
          <input value={p.descripcion} onChange={(e) => setP({ ...p, descripcion: e.target.value })} />
        </Campo>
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
        <div className="campo-completo lista-cantidades">
          {TIPOS_PIEZA.map((t) => (
            <div key={t} className="fila-cantidad">
              <span>
                <Icono nombre={ICONO_TIPO[t]} /> {ETIQUETA_TIPO_PLURAL[t]}
              </span>
              <NumeroPasos
                etiqueta={ETIQUETA_TIPO_PLURAL[t]}
                valor={p.incluye[t]}
                onCambiar={(n) => setP({ ...p, incluye: { ...p.incluye, [t]: n } })}
              />
            </div>
          ))}
        </div>
        <p className="tenue campo-completo">Resumen: {resumenPlan(p)}</p>
      </form>
    </Modal>
  );
}

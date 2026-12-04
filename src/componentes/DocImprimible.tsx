import type { Cliente, Mes, Pieza } from '../modelo/tipos';
import { ETIQUETA_TIPO } from '../modelo/catalogo';
import { fechaCorta, nombreMesCapital } from '../logica/fechas';
import { ordenarPiezas } from '../logica/piezas';
import { Isotipo } from './Isotipo';

/**
 * El mes con el formato del doc mensual (Saó · Cliente – Mes · tabla
 * Tipo/Objetivo/Contenido/Copy/Fecha) para enviarlo al cliente.
 * Solo se ve al imprimir o guardar como PDF.
 */
export function DocImprimible({ cliente, mes, piezas }: { cliente: Cliente; mes: Mes; piezas: Pieza[] }) {
  return (
    <div className="doc-imprimible" aria-hidden="true">
      <header className="doc-cabecera">
        <span className="marca">
          <Isotipo />
        </span>
      </header>
      <h1 className="doc-titulo">
        {cliente.nombreComercial} – {nombreMesCapital(mes, false)}
      </h1>
      <table className="doc-tabla">
        <thead>
          <tr>
            <th>Tipo</th>
            <th>Objetivo</th>
            <th>Contenido</th>
            <th>Copy</th>
            <th>Fecha</th>
          </tr>
        </thead>
        <tbody>
          {ordenarPiezas(piezas).map((p) => (
            <tr key={p.id}>
              <td>{ETIQUETA_TIPO[p.tipo]}</td>
              <td>{p.objetivo}</td>
              <td>
                {p.titulo && <b>{p.titulo}.</b>} {p.contenido}
              </td>
              <td className="doc-copy">{p.copy}</td>
              <td>{p.fecha ? fechaCorta(p.fecha) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

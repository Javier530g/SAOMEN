import { useState, type ReactNode } from 'react';
import { useDatos } from '../estado/DatosProvider';
import { Modal } from '../componentes/Modal';
import { Icono } from '../componentes/Icono';
import { useEsMovil } from '../componentes/useMedia';
import { conIva, formatoEuros, ivaDentro } from '../logica/cobros';
import { DibujoCuentas, DibujoHucha, DibujoIvaDentro, DibujoMasIva, DibujoSinIva, EcuacionIva } from './dibujosIva';

/**
 * «¿Cómo funciona el IVA?»: el camino del dinero con dibujos, de vuestro
 * precio a Hacienda, y los casos raros (precio cerrado, sin IVA). Se abre
 * desde Ajustes, la hucha, la cuenta del IVA y donde se elige el IVA.
 */

function Paso({ n, dibujo, titulo, children }: { n: number; dibujo: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <li className="guia-paso">
      <span className="guia-paso-dibujo" aria-hidden="true">
        {dibujo}
        <span className="guia-paso-n">{n}</span>
      </span>
      <div className="guia-paso-texto">
        <h3>{titulo}</h3>
        {children}
      </div>
    </li>
  );
}

export function GuiaIva({ onCerrar }: { onCerrar: () => void }) {
  const { datos } = useDatos();
  const esMovil = useEsMovil();
  const pct = datos.ajustes.iva.porDefecto || 21;
  const caja = datos.ajustes.iva.criterioCaja;
  const total = conIva(30000, pct);
  const cerrado = 50000;
  return (
    <Modal abierto completa={esMovil} titulo="Cómo funciona el IVA" clase="guia-iva" ancho={620} onCerrar={onCerrar}>
      <ol className="guia-pasos">
        <Paso n={1} dibujo={<DibujoMasIva />} titulo="Ponéis vuestro precio">
          <p>
            Escribís lo que cobráis vosotros, sin IVA. La app le suma el {pct} %: lo que paga el cliente sale solo.
          </p>
          <EcuacionIva total={total} pct={pct} />
        </Paso>
        <Paso n={2} dibujo={<span className="guia-moneda">€</span>} titulo="El cliente os lo paga todo">
          <p>
            Os llegan <b>{formatoEuros(total)}</b>, pero no todo es vuestro: <b>{formatoEuros(ivaDentro(total, pct))}</b> son de Hacienda. Al apuntar el pago, la
            app ya lo separa.
          </p>
        </Paso>
        <Paso n={3} dibujo={<DibujoCuentas />} titulo="Separáis el IVA">
          <p>
            Pasad el IVA a su propia cuenta. En <b>Cobros › Pagos</b> veis cuánto falta pasar y, al hacerlo, tocáis <b>«Ya lo he pasado»</b>.
          </p>
        </Paso>
        <Paso n={4} dibujo={<DibujoHucha />} titulo="Cada trimestre, a Hacienda">
          <p>
            El IVA se paga cada tres meses (modelo 303): hasta el 20 de abril, el 20 de julio, el 20 de octubre y el 30 de enero (si cae en fin de semana, hasta
            el lunes). La <b>hucha del IVA</b> del Resumen os dice cuánto.
          </p>
          <p className="tenue pequeno">
            {caja
              ? 'Tenéis puesto el criterio de caja: cuenta lo que se cobra, cuando se cobra.'
              : 'Lo normal: cuenta lo de cada mes en su trimestre, aunque el cliente aún no haya pagado (ese IVA hay que adelantarlo).'}
          </p>
        </Paso>
      </ol>

      <h2 className="guia-titulo">Casos especiales</h2>
      <div className="guia-casos">
        <div className="guia-caso">
          <DibujoIvaDentro />
          <b>Precio cerrado, con el IVA incluido</b>
          <p className="tenue pequeno">
            Si a un cliente le dais {formatoEuros(cerrado)} con todo, dentro van {formatoEuros(cerrado - ivaDentro(cerrado, pct))} vuestros y{' '}
            {formatoEuros(ivaDentro(cerrado, pct))} de IVA. Elegid «Con el IVA incluido» en ese cliente o en ese cobro.
          </p>
        </div>
        <div className="guia-caso">
          <DibujoSinIva />
          <b>Un cliente sin IVA</b>
          <p className="tenue pequeno">
            Hay casos sin IVA (por ejemplo, algunos clientes de fuera de España). Elegid «Sin IVA» en ese cliente. Si no lo tenéis claro, preguntad a la gestoría.
          </p>
        </div>
        <div className="guia-caso">
          <span className="guia-caso-icono" aria-hidden="true">
            <Icono nombre="archivo" tam={18} />
          </span>
          <b>Lo de antes no cambia</b>
          <p className="tenue pequeno">Lo que ya estaba apuntado sin IVA se queda como está. El IVA solo va en lo nuevo.</p>
        </div>
      </div>
    </Modal>
  );
}

/** El botón «¿Cómo funciona el IVA?», que abre la guía. */
export function BotonGuiaIva({ texto = '¿Cómo funciona el IVA?', clase = '' }: { texto?: string; clase?: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className={`boton-guia-iva ${clase}`} onClick={() => setAbierta(true)}>
        <span className="boton-guia-iva-icono" aria-hidden="true">?</span>
        {texto}
      </button>
      {abierta && <GuiaIva onCerrar={() => setAbierta(false)} />}
    </>
  );
}

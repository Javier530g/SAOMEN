import { useMemo, useState } from 'react';
import type { FechaISO, Mes } from '../modelo/tipos';
import { useDatos } from '../estado/DatosProvider';
import { useAviso } from '../componentes/Avisos';
import { Icono } from '../componentes/Icono';
import { Modal } from '../componentes/Modal';
import { hoyISO, nombreMes } from '../logica/fechas';
import { nuevoId } from '../logica/util';
import { centimosDeTexto, formatoEuros, textoDeCentimos } from '../logica/cobros';
import { cuentaIva, pagosPorPasar, type CuentaIva } from '../logica/cuentaIva';
import { diaConMes } from '../web/comunesWeb';
import { Monograma } from '../web/visual';
import { useCobros } from './EstadoCobros';
import { colorCliente } from './comunes';
import { ayer, ElegirFecha, Seccion } from './PiezasCobro';
import { diaYMes } from './visual';

/**
 * Cuentas separadas: lo vuestro y lo del IVA. De cada pago que llega con IVA,
 * esa parte se pasa a su propia cuenta; aquí se lleva cuánto falta pasar y
 * se apunta lo que ya se ha pasado.
 */

/** La cuenta del IVA con los datos de ahora. */
export function useCuentaIva(): CuentaIva {
  const { datos } = useDatos();
  const c = useCobros();
  return useMemo(() => cuentaIva([...c.vivos, ...c.presupuestos], datos.traspasosIva), [c.vivos, c.presupuestos, datos.traspasosIva]);
}

/** Dos huchas, la vuestra y la del IVA, con una moneda pasando de una a otra. */
export function DibujoCuentas() {
  return (
    <svg className="dibujo-cuentas" viewBox="0 0 64 64" aria-hidden="true">
      <path className="cuentas-flecha" d="M17 17 C 24 6, 40 6, 47 17" />
      <path className="cuentas-flecha" d="M42 15.5 L47.5 17.5 L48.5 11.5" />
      <circle className="cuentas-moneda" cx="32" cy="9" r="4.5" />
      <rect className="cuenta-vuestra" x="4" y="23" width="26" height="34" rx="8" />
      <rect className="cuenta-vuestra-nivel" x="8.5" y="34" width="17" height="18.5" rx="4.5" />
      <rect className="cuenta-iva" x="34" y="23" width="26" height="34" rx="8" />
      <rect className="cuenta-iva-nivel" x="38.5" y="43" width="17" height="9.5" rx="4.5" />
    </svg>
  );
}

/**
 * Lo vuestro y lo del IVA de lo que ha llegado en un mes, y cuánto falta
 * pasar a la cuenta del IVA. Para la pantalla de Pagos.
 */
export function TarjetaCuentas({ mes, total, iva }: { mes: Mes; total: number; iva: number }) {
  const cuenta = useCuentaIva();
  const base = total - iva;
  const nada = cuenta.cobrado === 0 && cuenta.pasado === 0;
  return (
    <section className="tarjeta tarjeta-cuentas">
      <header className="tarjeta-cuentas-cabecera">
        <DibujoCuentas />
        <div>
          <h2>Lo vuestro y lo del IVA</h2>
          <p className="tenue pequeno">Cada pago con IVA se parte en dos: lo vuestro y lo que va a la cuenta del IVA.</p>
        </div>
      </header>

      <div className="cuentas-mes">
        <span className="cuentas-mes-titulo">De lo que ha llegado en {nombreMes(mes, false)}</span>
        <div className="cuentas-dos">
          <div className="cuenta-caja cuenta-caja-vuestra">
            <span className="cuenta-caja-nombre">
              <i className="linea-iva-punto linea-iva-punto-base" /> Vuestro
            </span>
            <b>{formatoEuros(base)}</b>
          </div>
          <div className="cuenta-caja cuenta-caja-iva">
            <span className="cuenta-caja-nombre">
              <i className="linea-iva-punto linea-iva-punto-iva" /> IVA
            </span>
            <b>{formatoEuros(iva)}</b>
          </div>
        </div>
        {total > 0 && (
          <span className="linea-iva-barra" aria-hidden="true">
            <span className="linea-iva-base" style={{ flexGrow: base }} />
            {iva > 0 && <span className="linea-iva-iva" style={{ flexGrow: iva }} />}
          </span>
        )}
      </div>

      {nada ? (
        <p className="cuentas-estado cuentas-estado-nada">
          <Icono nombre="check" tam={16} /> Hasta ahora no ha llegado nada con IVA: todo es vuestro.
        </p>
      ) : (
        <FranjaPasar cuenta={cuenta} />
      )}
    </section>
  );
}

/**
 * Cuánto falta pasar a la cuenta del IVA (o que está todo), con el botón
 * para apuntar lo que se ha pasado. En Pagos y en la hucha del Resumen.
 */
export function FranjaPasar({ cuenta }: { cuenta: CuentaIva }) {
  const [abierta, setAbierta] = useState(false);
  const { porPasar } = cuenta;
  return (
    <>
      {porPasar > 0 ? (
        <div className="cuentas-estado cuentas-estado-falta">
          <span className="cuentas-estado-texto">
            <span className="cuentas-estado-flecha" aria-hidden="true">
              <Icono nombre="der" tam={16} />
            </span>
            <span>
              Falta pasar <b>{formatoEuros(porPasar)}</b> a la cuenta del IVA
            </span>
          </span>
          <button className="boton boton-pequeno boton-iva" onClick={() => setAbierta(true)}>
            <Icono nombre="check" tam={16} /> Ya lo he pasado
          </button>
        </div>
      ) : (
        <div className={`cuentas-estado ${porPasar < 0 ? 'cuentas-estado-de-mas' : 'cuentas-estado-ok'}`}>
          <span className="cuentas-estado-texto">
            <Icono nombre={porPasar < 0 ? 'alerta' : 'check'} tam={16} />
            <span>{porPasar < 0 ? <>Habéis pasado <b>{formatoEuros(-porPasar)}</b> de más a la cuenta del IVA</> : 'Todo el IVA cobrado está ya en su cuenta'}</span>
          </span>
          {cuenta.pasado > 0 && (
            <button className="boton-enlace pequeno" onClick={() => setAbierta(true)}>
              Ver lo pasado
            </button>
          )}
        </div>
      )}
      {abierta && <PasarIva cuenta={cuenta} onCerrar={() => setAbierta(false)} />}
    </>
  );
}

/**
 * Apuntar lo que se ha pasado a la cuenta del IVA: cuánto y cuándo. Debajo,
 * de qué pagos falta y lo que ya se ha pasado (se puede quitar).
 */
function PasarIva({ cuenta, onCerrar }: { cuenta: CuentaIva; onCerrar: () => void }) {
  const { datos, acciones } = useDatos();
  const c = useCobros();
  const aviso = useAviso();
  const hoy = hoyISO();
  const falta = Math.max(0, cuenta.porPasar);
  const [importe, setImporte] = useState(falta > 0 ? textoDeCentimos(falta) : '');
  const [fecha, setFecha] = useState<FechaISO>(hoy);
  const cobros = useMemo(() => new Map([...c.vivos, ...c.presupuestos].map((x) => [x.id, x])), [c.vivos, c.presupuestos]);
  const pendientes = pagosPorPasar(cuenta);
  const traspasos = datos.traspasosIva.slice().sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn));

  const centimos = centimosDeTexto(importe);
  const error = falta <= 0 ? null : centimos === null || centimos <= 0 ? 'Escribe cuánto habéis pasado, por ejemplo 63 o 63,50.' : null;
  const deMas = falta > 0 && centimos !== null && centimos > falta ? centimos - falta : 0;

  function apuntar() {
    if (error || centimos === null || falta <= 0) return;
    const t = new Date().toISOString();
    const nuevo = { id: nuevoId(), fecha, importe: centimos, creadoEn: t, actualizadoEn: t };
    acciones.guardarTraspasosIva([nuevo]);
    onCerrar();
    aviso(`Apuntado: ${formatoEuros(centimos)} pasados a la cuenta del IVA`, 'ok', () => acciones.eliminarTraspasosIva([nuevo.id]));
  }

  function quitar(id: string) {
    const t = datos.traspasosIva.find((x) => x.id === id);
    if (!t) return;
    acciones.eliminarTraspasosIva([id]);
    aviso(`Quitado: ${formatoEuros(t.importe)} del ${diaYMes(t.fecha)}`, 'ok', () => acciones.guardarTraspasosIva([t]));
  }

  return (
    <Modal
      abierto
      titulo={falta > 0 ? 'Pasar a la cuenta del IVA' : 'Lo pasado a la cuenta del IVA'}
      onCerrar={onCerrar}
      ancho={520}
      pie={
        falta > 0 ? (
          <>
            {error && importe.trim() && <span className="pie-error">{error}</span>}
            <button className="boton" onClick={onCerrar}>
              Cancelar
            </button>
            <button className="boton boton-primario" onClick={apuntar} disabled={!!error}>
              Apuntar
            </button>
          </>
        ) : (
          <button className="boton" onClick={onCerrar}>
            Cerrar
          </button>
        )
      }
    >
      <div className="pasar-iva">
        <div className={`pasar-iva-heroe ${falta > 0 ? '' : 'pasar-iva-heroe-ok'}`}>
          <DibujoCuentas />
          <div>
            {falta > 0 ? (
              <>
                <span className="tenue">Falta pasar</span>
                <b>{formatoEuros(falta)}</b>
                <span className="tenue pequeno">
                  de {formatoEuros(cuenta.cobrado)} de IVA cobrado{cuenta.pasado > 0 ? ` · ya habéis pasado ${formatoEuros(cuenta.pasado)}` : ''}
                </span>
              </>
            ) : cuenta.porPasar < 0 ? (
              <>
                <span className="tenue">Habéis pasado de más</span>
                <b>{formatoEuros(-cuenta.porPasar)}</b>
                <span className="tenue pequeno">
                  Pasasteis {formatoEuros(cuenta.pasado)} y el IVA cobrado es {formatoEuros(cuenta.cobrado)}. Si se quitó algún pago, devolved lo de más a vuestra cuenta y quitad aquí ese traspaso.
                </span>
              </>
            ) : (
              <>
                <span className="tenue">Todo pasado</span>
                <b>{formatoEuros(cuenta.pasado)}</b>
                <span className="tenue pequeno">Todo el IVA cobrado está ya en su cuenta.</span>
              </>
            )}
          </div>
        </div>

        {falta > 0 && (
          <>
            <Seccion icono="euro" titulo="¿Cuánto habéis pasado?">
              <div className="entrada-euros">
                <input className="entrada-grande" inputMode="decimal" aria-label="Cuánto habéis pasado" value={importe} onChange={(e) => setImporte(e.target.value)} />
                <span>€</span>
              </div>
              {deMas > 0 && <p className="aviso-suave pequeno">Son {formatoEuros(deMas)} más de lo que falta: quedará como pasado de más.</p>}
            </Seccion>

            <Seccion icono="calendario" titulo="¿Cuándo?">
              <ElegirFecha
                valor={fecha}
                onCambiar={setFecha}
                max={hoy}
                rapidas={[
                  ['Hoy', hoy],
                  ['Ayer', ayer(hoy)],
                ]}
              />
            </Seccion>

            <Seccion icono="lista" titulo="De qué pagos es">
              <ul className="lista-pasar-iva">
                {pendientes.slice(0, 6).map((x) => {
                  const cobro = cobros.get(x.cobroId);
                  const cliente = cobro ? c.clienteDe(cobro) : undefined;
                  const parte = x.pasado > 0;
                  return (
                    <li key={`${x.cobroId}-${x.plazoId}-${x.n}`} className="fila-pasar-iva" style={colorCliente(cliente)}>
                      <Monograma cliente={cliente} tam={32} />
                      <span className="fila-pasar-iva-textos">
                        <b>{cliente?.nombre ?? 'Cliente borrado'}</b>
                        <span className="tenue">
                          {cobro ? c.concepto(cobro) : 'Cobro borrado'} · llegó el {diaYMes(x.fecha)}
                        </span>
                      </span>
                      <span className="fila-pasar-iva-importe">
                        <b>{formatoEuros(x.iva - x.pasado)}</b>
                        <span className="tenue">{parte ? `de ${formatoEuros(x.iva)} de IVA` : `de ${formatoEuros(x.total)}`}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {pendientes.length > 6 && <p className="tenue pequeno">Y {pendientes.length - 6} pagos más, más antiguos.</p>}
            </Seccion>
          </>
        )}

        {traspasos.length > 0 && (
          <Seccion icono="check" titulo="Lo que ya habéis pasado">
            <ul className="lista-traspasos">
              {traspasos.map((t) => (
                <li key={t.id} className="fila-traspaso">
                  <span className="fila-traspaso-icono" aria-hidden="true">
                    <Icono nombre="der" tam={14} />
                  </span>
                  <span className="fila-traspaso-textos">
                    <b>{formatoEuros(t.importe)}</b>
                    <span className="tenue">El {diaConMes(t.fecha).toLowerCase()}</span>
                  </span>
                  <button className="boton-icono" onClick={() => quitar(t.id)} aria-label={`Quitar ${formatoEuros(t.importe)} del ${diaYMes(t.fecha)}`} title="Quitar">
                    <Icono nombre="papelera" tam={17} />
                  </button>
                </li>
              ))}
            </ul>
          </Seccion>
        )}
      </div>
    </Modal>
  );
}

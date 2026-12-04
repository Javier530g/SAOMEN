import { describe, expect, it } from 'vitest';
import { filasGuion } from './guion';
import { PLANTILLA_GUION } from '../modelo/catalogo';

describe('guion → tabla del PDF', () => {
  it('lee la plantilla: secciones y planos', () => {
    const guion = PLANTILLA_GUION.replace('Plano 1:', 'Plano 1: Primer plano de la taza').replace(
      'Lo primero que se ve y se oye:',
      'Lo primero que se ve y se oye: «¿Sabes cómo se hace?»',
    );
    expect(filasGuion(guion)).toEqual([
      { seccion: 'GANCHO (0-3 s)' },
      { plano: 'Lo primero que se ve y se oye', texto: '«¿Sabes cómo se hace?»' },
      { seccion: 'DESARROLLO' },
      { plano: 'Plano 1', texto: 'Primer plano de la taza' },
      { plano: 'Plano 2', texto: '' },
      { plano: 'Plano 3', texto: '' },
      { seccion: 'CIERRE / LLAMADA A LA ACCIÓN' },
    ]);
  });

  it('barra como separador y líneas sueltas', () => {
    expect(filasGuion('Detalle manos | Se muele el café\nTexto en pantalla sin plano\n\n')).toEqual([
      { plano: 'Detalle manos', texto: 'Se muele el café' },
      { plano: '', texto: 'Texto en pantalla sin plano' },
    ]);
  });

  it('una frase larga con dos puntos al final no es un plano', () => {
    const larga = 'Contamos la historia del obrador desde que abrió en 1990: con la abuela';
    expect(filasGuion(larga)).toEqual([{ plano: '', texto: larga }]);
  });
});

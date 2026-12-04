import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, pdf } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import amiko400 from '@fontsource/amiko/files/amiko-latin-400-normal.woff?url';
import amiko600 from '@fontsource/amiko/files/amiko-latin-600-normal.woff?url';
import amiko700 from '@fontsource/amiko/files/amiko-latin-700-normal.woff?url';
import cormorant500 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff?url';
import cormorant600 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-italic.woff?url';
import type { Ajustes, CampoOpcional, Cliente, EstadoMes, Evento, FechaISO, Mes, Pieza } from '../modelo/tipos';
import { ETIQUETA_TIPO } from '../modelo/catalogo';
import { DIAS_SEMANA_CORTOS, cuadriculaMes, diaSemana, mesDeFecha, nombreMes, nombreMesCapital, partesFecha } from '../logica/fechas';
import { ordenarPiezas, tituloVisible } from '../logica/piezas';
import { filasGuion } from '../logica/guion';
import { CAJA_ISOTIPO, RUTA_ISOTIPO } from '../componentes/Isotipo';

/**
 * El PDF del mes para el cliente, con el diseño de la plantilla de Saó:
 * 1. Portada con el calendario (publicaciones en burdeos, historias en azul).
 * 2. Piezas del mes: una ficha por pieza con objetivo, contenido y copy.
 * 3. Guiones en tabla (plano / lo que se dice) y las grabaciones del mes.
 *
 * Se genera en el navegador como PDF de verdad (texto seleccionable) y se
 * descarga. Este módulo solo se carga al pulsar el botón.
 */

export interface DatosPdfMes {
  cliente: Cliente;
  mes: Mes;
  piezas: Pieza[];
  eventos: Evento[];
  estado: EstadoMes;
  ajustes: Ajustes;
}

export function generarPdfMes(datos: DatosPdfMes): Promise<Blob> {
  return pdf(<DocMes {...datos} />).toBlob();
}

// ---------- Letras, guiones y emojis ----------

// Las de la plantilla: Amiko para el texto y Cormorant Garamond en cursiva.
Font.register({
  family: 'Amiko',
  fonts: [{ src: amiko400 }, { src: amiko600, fontWeight: 600 }, { src: amiko700, fontWeight: 700 }],
});
Font.register({
  family: 'Cormorant',
  fonts: [
    { src: cormorant500, fontStyle: 'italic', fontWeight: 500 },
    { src: cormorant600, fontStyle: 'italic', fontWeight: 600 },
  ],
});

// Sin partir palabras con guiones (las reglas de la librería son las del inglés);
// solo se cortan, sin guion, las larguísimas como los enlaces.
Font.registerHyphenationCallback((palabra) =>
  palabra.length <= 24 ? [palabra] : (palabra.match(/.{1,12}/gu) ?? [palabra]).map((string) => ({ string, hyphen: null })),
);

// Los emojis del copy se dibujan con los del propio sistema (los de Apple en
// Mac y iPhone), sin pedir nada a internet.
Font.registerEmojiSource({ builder: emojiComoImagen, withVariationSelectors: true });

function emojiComoImagen(codigos: string): string {
  const emoji = String.fromCodePoint(...codigos.split('-').map((h) => parseInt(h, 16)));
  const lado = 96;
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = lado;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return '';
  ctx.font = `${lado * 0.82}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, lado / 2, lado * 0.54);
  return lienzo.toDataURL('image/png');
}

// ---------- Estilos ----------

const mm = (n: number) => (n * 72) / 25.4;

const C = {
  burdeos: '#5C0601',
  azul: '#99DAFF',
  crema: '#FFF5E5',
  beige: '#F6E6CC',
  fuera: '#FFF9EE',
  blanco: '#FFFFFF',
  texto: '#3A2420',
  tenue: '#B08D86',
  num: '#DCC3BB',
  linea: '#ECD9CF',
  borde: '#E6D2C9',
};

const mayus = (tam: number, espacio: number): Style => ({
  fontSize: tam,
  fontWeight: 700,
  letterSpacing: tam * espacio,
  textTransform: 'uppercase',
});
const cursiva = (peso: 500 | 600, tam: number): Style => ({
  fontFamily: 'Cormorant',
  fontStyle: 'italic',
  fontWeight: peso,
  fontSize: tam,
});

const s = StyleSheet.create({
  pagina: {
    paddingVertical: mm(14),
    paddingHorizontal: mm(15),
    backgroundColor: C.crema,
    color: C.burdeos,
    fontFamily: 'Amiko',
    fontSize: 8.5,
    lineHeight: 1.35,
  },

  // Portada
  cliente: { marginTop: mm(6), fontSize: 30, fontWeight: 700, lineHeight: 1.1 },
  mes: { ...cursiva(500, 30), lineHeight: 1.1 },
  pildoras: { flexDirection: 'row', gap: mm(2.5), marginTop: mm(6), marginBottom: mm(8) },
  pildora: {
    ...mayus(6.5, 0.25),
    paddingVertical: mm(1.6),
    paddingHorizontal: mm(4.5),
    borderWidth: 0.85,
    borderColor: C.burdeos,
    borderRadius: 99,
  },
  llena: { backgroundColor: C.burdeos, color: C.crema },
  calendario: { flexGrow: 1, gap: mm(1.6) },
  calFila: { flexDirection: 'row', gap: mm(1.6) },
  calSemana: { flexGrow: 1, flexBasis: 0 },
  calLateral: { width: mm(7), paddingTop: mm(1.5), fontSize: 6.8, fontWeight: 700 },
  calCabecera: { ...mayus(6.8, 0.25), flex: 1, paddingLeft: mm(1.5), paddingBottom: mm(0.5) },
  celda: {
    flex: 1,
    position: 'relative',
    gap: mm(1.2),
    paddingTop: mm(5),
    paddingHorizontal: mm(1.5),
    paddingBottom: mm(1.5),
    borderRadius: mm(2.2),
    backgroundColor: C.blanco,
  },
  celdaFinde: { backgroundColor: C.beige },
  celdaFuera: { backgroundColor: C.fuera },
  celdaNum: { position: 'absolute', top: mm(1.2), right: mm(1.8), fontSize: 6.5, fontWeight: 700, color: C.num },
  chip: { paddingVertical: mm(1.1), paddingHorizontal: mm(1.6), borderRadius: mm(1.4), lineHeight: 1.15 },
  chipFeed: { backgroundColor: C.burdeos, color: C.crema },
  chipHistoria: { backgroundColor: C.azul, color: C.burdeos },
  chipEvento: { borderWidth: 0.85, borderStyle: 'dashed', borderColor: C.burdeos },
  chipTipo: { ...mayus(5.4, 0.08) },
  chipObj: { ...cursiva(600, 8.5) },
  chipMas: { fontSize: 6, fontWeight: 700, color: C.tenue },
  leyenda: { flexDirection: 'row', gap: mm(7), marginTop: mm(4) },
  leyendaItem: { ...mayus(6.5, 0.25), flexDirection: 'row', alignItems: 'center', gap: mm(2) },
  muestra: { width: mm(3.6), height: mm(3.6), borderRadius: mm(0.9) },

  // Cabecera de las demás páginas
  cab: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: mm(5) },
  cabTexto: { ...mayus(6.8, 0.3) },
  seccion: { ...mayus(9, 0.3), marginBottom: mm(4) },

  // Fichas
  filaFichas: { flexDirection: 'row', gap: mm(3.5), marginBottom: mm(3.5) },
  ficha: {
    flex: 1,
    gap: mm(1.2),
    padding: mm(3.5),
    paddingLeft: mm(4.5),
    borderLeftWidth: mm(1.8),
    borderLeftColor: C.burdeos,
    borderRadius: mm(2.5),
    backgroundColor: C.blanco,
  },
  fichaCab: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: mm(2) },
  fichaDia: { ...mayus(7.5, 0.12) },
  tipo: { ...mayus(5.4, 0.18), paddingVertical: mm(0.8), paddingHorizontal: mm(2.6), borderRadius: 99 },
  fichaObj: { ...cursiva(600, 11), lineHeight: 1.1 },
  fichaTitulo: { fontSize: 8.5, fontWeight: 700, color: C.texto },
  etiqueta: { ...mayus(5.4, 0.25), marginTop: mm(1), color: C.tenue },
  texto: { fontSize: 7.8, color: C.texto },

  // Guiones
  guion: { gap: mm(3), marginBottom: mm(4), padding: mm(5), borderRadius: mm(2.5), backgroundColor: C.blanco },
  guionCab: { flexDirection: 'row', alignItems: 'center', gap: mm(3) },
  guionTitulo: { ...mayus(7.8, 0.2), flex: 1 },
  tabla: { borderTopWidth: 0.7, borderLeftWidth: 0.7, borderColor: C.borde, fontSize: 8 },
  tablaFila: { flexDirection: 'row' },
  celdaTabla: { paddingVertical: mm(2.2), paddingHorizontal: mm(2.5), borderRightWidth: 0.7, borderBottomWidth: 0.7, borderColor: C.borde },
  colPlano: { width: '36%', fontWeight: 600, color: C.burdeos },
  colTexto: { width: '64%', color: C.texto },
  th: { ...mayus(6.3, 0.08), backgroundColor: C.beige },
  tablaSeccion: { ...mayus(6.3, 0.2), width: '100%', backgroundColor: C.crema },

  // Grabaciones
  recuadro: { padding: mm(5), borderRadius: mm(2.5), backgroundColor: C.blanco },
  recuadroTitulo: { ...mayus(6.6, 0.25), marginBottom: mm(2) },
  lista: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { width: '33.33%', paddingVertical: mm(1.8), paddingRight: mm(4), borderBottomWidth: 0.7, borderColor: C.linea, fontSize: 7.8 },
  negrita: { fontWeight: 700 },
});

// ---------- Documento ----------

const esFeed = (p: Pieza) => p.tipo !== 'historia';
const diaCorto = (f: FechaISO) => `${DIAS_SEMANA_CORTOS[diaSemana(f)]} ${partesFecha(f)[2]}`;
const usa = (ajustes: Ajustes, p: Pieza, c: CampoOpcional) => ajustes.camposActivos[p.tipo].includes(c);

function DocMes({ cliente, mes, piezas, eventos, estado, ajustes }: DatosPdfMes) {
  const ordenadas = ordenarPiezas(piezas);
  const grabaciones = eventos
    .filter((e) => e.tipo === 'grabacion')
    .sort((a, b) => (a.fecha + (a.hora ?? '')).localeCompare(b.fecha + (b.hora ?? '')));
  const conGuion = ordenadas.filter((p) => usa(ajustes, p, 'guion') && p.guion.trim());
  const cabecera = `${cliente.nombreComercial} · ${nombreMesCapital(mes, false)}`;
  const filas = Array.from({ length: Math.ceil(ordenadas.length / 3) }, (_, i) => ordenadas.slice(i * 3, i * 3 + 3));

  return (
    <Document title={`${cliente.nombreComercial} · ${nombreMesCapital(mes)}`} author="Saó" creator="Saó" producer="Saó" language="es">
      <Portada cliente={cliente} mes={mes} piezas={ordenadas} grabaciones={grabaciones} estado={estado} ajustes={ajustes} />

      {ordenadas.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecera texto={cabecera} />
          <Text style={s.seccion}>Piezas del mes</Text>
          {filas.map((fila, i) => (
            // Cada fila de tres va entera a una página, salvo que no quepa ni sola (un copy larguísimo).
            <View key={i} style={s.filaFichas} wrap={fila.every((p) => p.copy.length + p.contenido.length < 1800) ? false : undefined}>
              {fila.map((p) => (
                <Ficha key={p.id} p={p} ajustes={ajustes} />
              ))}
              {Array.from({ length: 3 - fila.length }, (_, j) => (
                <View key={`hueco-${j}`} style={{ flex: 1 }} />
              ))}
            </View>
          ))}
          {conGuion.length === 0 && grabaciones.length > 0 && <Grabaciones grabaciones={grabaciones} />}
        </Page>
      )}

      {conGuion.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecera texto={cabecera} />
          <Text style={s.seccion}>Guiones</Text>
          {conGuion.map((p) => (
            <Guion key={p.id} p={p} mes={mes} />
          ))}
          {grabaciones.length > 0 && <Grabaciones grabaciones={grabaciones} />}
        </Page>
      )}
    </Document>
  );
}

function Logo({ alto }: { alto: number }) {
  const [, , ancho, altoCaja] = CAJA_ISOTIPO.split(' ').map(Number);
  return (
    <Svg viewBox={CAJA_ISOTIPO} style={{ height: alto, width: (alto * ancho) / altoCaja }}>
      <Path d={RUTA_ISOTIPO} fill={C.burdeos} fillRule="evenodd" />
    </Svg>
  );
}

function Cabecera({ texto }: { texto: string }) {
  return (
    <View style={s.cab} fixed>
      <Logo alto={mm(10)} />
      <Text style={s.cabTexto}>{texto}</Text>
    </View>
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
}: Omit<DatosPdfMes, 'eventos'> & { grabaciones: Evento[] }) {
  const dias = cuadriculaMes(mes);
  const semanas = Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
  const maxChips = semanas.length > 5 ? 2 : 3;
  const aceptado = estado === 'aceptado';

  return (
    <Page size="A4" style={s.pagina} wrap={false}>
      <Logo alto={mm(14)} />
      <Text style={s.cliente}>{cliente.nombreComercial}</Text>
      <Text style={s.mes}>{nombreMesCapital(mes)}</Text>
      <View style={s.pildoras}>
        <Text style={aceptado ? s.pildora : [s.pildora, s.llena]}>Borrador</Text>
        <Text style={aceptado ? [s.pildora, s.llena] : s.pildora}>Aceptado</Text>
      </View>

      <View style={s.calendario}>
        <View style={s.calFila}>
          <View style={{ width: mm(7) }} />
          {DIAS_SEMANA_CORTOS.map((d) => (
            <Text key={d} style={s.calCabecera}>
              {d}
            </Text>
          ))}
        </View>
        {semanas.map((semana, i) => (
          <View key={semana[0]} style={[s.calFila, s.calSemana]}>
            <Text style={s.calLateral}>S{i + 1}</Text>
            {semana.map((f) => (
              <Dia key={f} fecha={f} mes={mes} piezas={piezas} grabaciones={grabaciones} maxChips={maxChips} ajustes={ajustes} />
            ))}
          </View>
        ))}
      </View>

      <View style={s.leyenda}>
        <View style={s.leyendaItem}>
          <View style={[s.muestra, { backgroundColor: C.burdeos }]} />
          <Text>Publicación</Text>
        </View>
        <View style={s.leyendaItem}>
          <View style={[s.muestra, { backgroundColor: C.azul }]} />
          <Text>Historia</Text>
        </View>
        {grabaciones.length > 0 && (
          <View style={s.leyendaItem}>
            <View style={[s.muestra, s.chipEvento]} />
            <Text>Grabación</Text>
          </View>
        )}
      </View>
    </Page>
  );
}

function Dia({
  fecha,
  mes,
  piezas,
  grabaciones,
  maxChips,
  ajustes,
}: {
  fecha: FechaISO;
  mes: Mes;
  piezas: Pieza[];
  grabaciones: Evento[];
  maxChips: number;
  ajustes: Ajustes;
}) {
  const dentro = mesDeFecha(fecha) === mes;
  const estilo = [s.celda, diaSemana(fecha) >= 5 ? s.celdaFinde : {}, dentro ? {} : s.celdaFuera];
  if (!dentro) return <View style={estilo} />;

  const chips = [
    ...grabaciones
      .filter((e) => e.fecha === fecha)
      .map((e) => (
        <View key={e.id} style={[s.chip, s.chipEvento]}>
          <Text style={s.chipTipo}>Grabación</Text>
          {e.hora && <Text style={s.chipObj}>{e.hora}</Text>}
        </View>
      )),
    ...piezas
      .filter((p) => p.fecha === fecha)
      .map((p) => (
        <View key={p.id} style={[s.chip, esFeed(p) ? s.chipFeed : s.chipHistoria]}>
          <Text style={s.chipTipo}>{ETIQUETA_TIPO[p.tipo]}</Text>
          {usa(ajustes, p, 'objetivo') && p.objetivo && <Text style={s.chipObj}>{p.objetivo}</Text>}
        </View>
      )),
  ];
  const sobran = chips.length - maxChips;
  return (
    <View style={estilo}>
      <Text style={s.celdaNum}>{partesFecha(fecha)[2]}</Text>
      {chips.slice(0, sobran > 0 ? maxChips - 1 : maxChips)}
      {sobran > 0 && <Text style={s.chipMas}>+{sobran + 1} más</Text>}
    </View>
  );
}

// ---------- 2. Fichas de las piezas ----------

function Ficha({ p, ajustes }: { p: Pieza; ajustes: Ajustes }) {
  const feed = esFeed(p);
  return (
    <View style={[s.ficha, feed ? {} : { borderLeftColor: C.azul }]}>
      <View style={s.fichaCab}>
        <Text style={s.fichaDia}>
          {p.fecha ? diaCorto(p.fecha) : 'Sin día'}
          {p.hora && ` · ${p.hora}`}
        </Text>
        <Text style={[s.tipo, feed ? s.chipFeed : s.chipHistoria]}>{ETIQUETA_TIPO[p.tipo]}</Text>
      </View>
      {usa(ajustes, p, 'objetivo') && p.objetivo && <Text style={s.fichaObj}>{p.objetivo}</Text>}
      {p.titulo.trim() && <Text style={s.fichaTitulo}>{p.titulo}</Text>}
      {usa(ajustes, p, 'contenido') && p.contenido.trim() && (
        <>
          <Text style={s.etiqueta}>Contenido</Text>
          <Text style={s.texto}>{p.contenido.trim()}</Text>
        </>
      )}
      {usa(ajustes, p, 'copy') && p.copy.trim() && (
        <>
          <Text style={s.etiqueta}>Copy</Text>
          <Text style={s.texto}>{p.copy.trim()}</Text>
        </>
      )}
    </View>
  );
}

// ---------- 3. Guiones y grabaciones ----------

function Guion({ p, mes }: { p: Pieza; mes: Mes }) {
  const cuando = p.fecha
    ? `día ${partesFecha(p.fecha)[2]} de ${nombreMes(mesDeFecha(p.fecha), false)}`
    : `sin día · ${nombreMes(mes, false)}`;
  const filas = filasGuion(p.guion);
  // Un guion normal va entero a una página; solo se parte el que no cabe en una sola.
  const largo = filas.length > 18 || p.guion.length > 1500;
  return (
    <View style={s.guion} wrap={largo ? undefined : false}>
      {/* Que el título no se quede solo al final de una hoja */}
      <View style={s.guionCab} minPresenceAhead={mm(25)}>
        <Text style={[s.tipo, s.chipFeed]}>{ETIQUETA_TIPO[p.tipo]}</Text>
        <Text style={s.guionTitulo}>
          {tituloVisible(p)} · {cuando}
        </Text>
      </View>
      <View style={s.tabla}>
        <View style={s.tablaFila} wrap={false}>
          <Text style={[s.celdaTabla, s.th, { width: '36%' }]}>Plano</Text>
          <Text style={[s.celdaTabla, s.th, { width: '64%' }]}>Lo que se dice o sale en cámara</Text>
        </View>
        {filas.map((f, i) =>
          'seccion' in f ? (
            <View key={i} style={s.tablaFila} wrap={false} minPresenceAhead={mm(10)}>
              <Text style={[s.celdaTabla, s.tablaSeccion]}>{f.seccion}</Text>
            </View>
          ) : (
            <View key={i} style={s.tablaFila} wrap={false}>
              <Text style={[s.celdaTabla, s.colPlano]}>{f.plano}</Text>
              <Text style={[s.celdaTabla, s.colTexto]}>{f.texto}</Text>
            </View>
          ),
        )}
      </View>
    </View>
  );
}

function Grabaciones({ grabaciones }: { grabaciones: Evento[] }) {
  return (
    <View style={s.recuadro} wrap={false}>
      <Text style={s.recuadroTitulo}>Grabaciones y fotos</Text>
      <View style={s.lista}>
        {grabaciones.map((e) => (
          <Text key={e.id} style={s.item}>
            <Text style={s.negrita}>
              {diaCorto(e.fecha)}
              {e.hora && ` · ${e.hora}`}
            </Text>{' '}
            · {e.titulo}
          </Text>
        ))}
      </View>
    </View>
  );
}

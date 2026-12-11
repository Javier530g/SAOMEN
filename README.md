# Saó · Planificador de contenido

Aplicación web para planificar el contenido mensual de redes sociales de los clientes del estudio. Reúne en un solo sitio lo que antes estaba repartido entre el **doc mensual de cada cliente** (Google Docs) y el **calendario de subidas** (Google Calendar).

- **Hoy** (pantalla de inicio): lo pendiente de hoy, mañana, esta semana y la que viene, y lo retrasado. Cuando todo lo de hoy está subido (y las tareas hechas), la sección se pliega en una barra verde «Hoy, todo subido»; tocándola se despliega para ver lo hecho y se vuelve a plegar. Si se desmarca algo, vuelve a verse entera. Arriba, **Por grabar** reúne todo lo que queda por grabar del mes (reels, salvo los marcados «¿Hay que grabarlo? No», e historias marcadas «¿Hay que grabarla? Sí», también lo retrasado y lo que aún no tiene día) y, en la última semana del mes, también lo del mes siguiente; por cliente, con su grabación programada (en ámbar si algo se sube antes de grabarlo) o un botón para programarla. Un toque en el cliente despliega lo que hay por grabar y un toque en una pieza abre su guion. Al lado, **Por editar** funciona igual con lo que ya se puede editar o diseñar (lo grabado, los reels e historias que no se graban, los carruseles y las publicaciones): un toque en el cliente despliega sus piezas con su estado y su día, un toque en una pieza abre su ficha y «Ver todo …» lleva a su mes. **Por confirmar** recoge lo programado cuyo día ya pasó, para marcarlo como subido. En la última semana avisa de los clientes que aún no tienen el mes siguiente («Enero sin planificar»). Un toque marca como subido; botones para copiar el copy y abrir los guiones de una grabación. Filtro por persona del equipo.
- **Grabaciones**: al marcar una grabación como hecha, la app pregunta qué se ha grabado (viene marcado lo de esa grabación); solo al confirmar queda hecha y esas piezas pasan a *grabado*. Cerrar la ventana (X, tocar fuera o Cancelar) no cambia nada, y volver a dejarla pendiente devuelve esas piezas a «Por grabar». Los guiones de una grabación son los de su mes y, si se graba en la última semana o el mes ya está grabado, también los del siguiente.
- **Equipo** (Ajustes): nombres del estudio. Cada cliente tiene quien lo lleva y sus piezas nuevas se le asignan; se puede cambiar por pieza.
- **Añadir · «¿Qué es?»**: botones grandes con icono y color, en dos filas: *Contenido* (reel, historia, carrusel, publicación) y *Agenda* (grabación, reunión, entrega, otro). No hay desplegable de «tipo de tarea»: lo de la agenda también se cambia con esos botones en su ficha. Lo de la agenda puede ir sin cliente (una reunión interna, por ejemplo).
- **Calendario**: todos los clientes juntos, cada uno con su color. Muestra reels, historias, carruseles, publicaciones, grabaciones, reuniones, entregas y festivos. Las piezas se pueden arrastrar a otro día. Cada pieza es del mes de su fecha: si se arrastra a un día de otro mes (los de los bordes, en gris), pasa a ese mes y un aviso lo dice, con «Deshacer». Esos días muestran lo que tienen de los meses vecinos; en el móvil, tocarlos lleva a ese mes.
- **Mes de cada cliente**: el doc mensual convertido en tabla editable (Tipo · Objetivo · Contenido · Copy · Fecha · Estado), con su calendario y una pestaña de **guiones** para el día de grabación. En móvil y tablet se ve compacta, una línea por pieza.
- **Mover** (ficha o tabla): cuando el cliente pide algo que no estaba previsto, la pieza que ocupaba ese día pasa a otro día libre, empuja a las siguientes un hueco (la última va al mes que viene) o pasa al mes que viene sin día. Al añadir algo en un día ocupado, la app avisa y ofrece moverla.
- **Cambiar de mes, siempre a mano**: en el móvil el mes flota abajo, encima de la barra, al alcance del pulgar y visible aunque se baje por la página; en el calendario del móvil también se cambia deslizando a los lados. En tablet y escritorio va en la cabecera, que se queda fija arriba al bajar, y las flechas ← → del teclado cambian de mes. Tocar el nombre del mes permite saltar a cualquiera; «Hoy» vuelve al actual.
- **Volver siempre a donde estabas**: al entrar en una página desde otra (un aviso de Hoy, una tarjeta de cliente…) sale arriba la flecha ←, que vuelve a la página anterior con su scroll y su mes; el «atrás» del móvil hace lo mismo. Al bajar por la página, la flecha se queda flotando arriba a la izquierda. Las pestañas de la barra son el punto de partida y no la llevan. Filtros, vista y búsqueda se recuerdan al ir y volver ([src/estado/Navegacion.tsx](src/estado/Navegacion.tsx)).
- **Cambios de pantalla animados**: al cambiar de pestaña la pantalla nueva entra deslizándose desde el lado de la pestaña tocada, y en la barra de abajo una píldora se desliza hasta ella. Entrar en un cliente o en una nota entra por la derecha; volver, por la izquierda. La barra y la zona de la hora se quedan quietas. Además, animaciones cortas (menos de medio segundo, solo con transform y opacidad para que vayan fluidas): estallido al marcar algo hecho y confeti al terminar lo de hoy, el calendario se desliza al cambiar de mes, los pasos de «Añadir» se deslizan, la raya de Tabla / Calendario / Guiones se mueve a la pestaña elegida, los contadores saltan al cambiar y menús, avisos y hojas aparecen con un poco de rebote. Con «reducir movimiento» activado en el sistema no se anima nada ([src/estado/transiciones.ts](src/estado/transiciones.ts), [src/componentes/animaciones.ts](src/componentes/animaciones.ts)).
- **Notas** (en la barra, después de Planes): el «WhatsApp de SAÓ», con el isotipo de avatar (con gorrito en Navidad), el fondo con el isotipo muy suave y los colores de la marca. La lista es un **mosaico de tarjetas**: *Muy importante* = tarjeta grande en burdeos, arriba del todo; *Importante* = mediana; *A tener en cuenta* = pequeña. Lo nuevo de las demás sale con la **tarjeta remarcada** (y «Nueva» o el número de mensajes nuevos) hasta que se abre, primero dentro de su nivel; la nota que acabas de apuntar se ilumina un momento. Las de *A tener en cuenta* que nadie mueve **se van apagando** (a los 3, 7 y 14 días) y al mes pasan a **«En el olvido»**, plegado al final; una respuesta o una edición las revive. Cada nota se abre como una conversación (burbujas, separadores de día, «N mensajes sin leer»); en pantallas anchas, al lado del mosaico. Se buscan, se filtran (sin leer, muy importantes, resueltas), se marcan como resueltas y se eliminan. Los **enlaces** de las notas y de los mensajes salen en azul y se pueden pulsar, pero antes se pregunta «¿Abrir el enlace?» (con la web a la que lleva), para no abrir nada sin querer; lo mismo con el *Enlace* y las *Notas internas* de cada pieza, que salen como botones debajo del cuadro ([src/componentes/Enlaces.tsx](src/componentes/Enlaces.tsx)). Cada mensaje es un registro aparte, así que dos respuestas a la vez no se pisan. Sin teléfonos, emails ni datos bancarios.
- **Parte web** (clientes que contratan una página web, una tienda online o una landing): la app tiene dos partes, **Redes | Web**, y se pasa de una a otra con el selector de arriba de *Hoy* en el móvil (de lado a lado, como cambiar de app) o junto al logo en pantallas anchas. Si en Web hay fechas de hoy o retrasadas sin hacer, el botón «Web» lo avisa con un número rojo desde Redes. Al abrir la app se empieza en Redes, salvo que en **Ajustes → Al abrir la app** se elija *Empezar en Web* en ese dispositivo (cada persona elige la parte que más usa; se abre en Web solo al abrir la app, no al recargar ni con un enlace a otra pantalla). Notas y Ajustes son comunes. Web tiene sus pestañas ([src/web/](src/web/)):
  - **Resumen**: lo retrasado, lo de hoy, esta semana y las dos siguientes (entregas, revisiones y reuniones, con su círculo para marcarlas hechas), los proyectos en marcha con sus horas, cómo va el **pack de horas** de cada cliente (en ámbar si queda poco, «Renovar» si se ha gastado o ha caducado) y el tiempo apuntado esta semana, por persona.
  - **Calendario**: las fechas de todos los clientes web con su color; en pantallas anchas se arrastran a otro día.
  - **Proyectos**: por estado (*En curso*, *En revisión*, *Propuesta*, *Pausado*; los *Entregados*, aparte). Cada proyecto tiene su tipo (página web, tienda online, landing u otro), horas previstas, fechas, tiempo apuntado (la barra se pone en rojo si se pasa de lo previsto), enlaces (web de pruebas, diseño…) y notas. Al crearlo se puede poner ya la fecha de entrega.
  - **Clientes**: los de web van aparte de los de redes; al crear uno se puede elegir «¿Ya es cliente de redes?» y se copian su nombre, sector y color. Cada cliente tiene sus proyectos, packs de horas, próximas fechas, el tiempo por meses y notas. Archivar y eliminar como en redes (al eliminar, el aviso dice todo lo que se borra).
  - **Apuntar tiempo**: cliente, proyecto (o ninguno: retoques, soporte…), si se descuenta de un pack, cuánto (horas y minutos o un toque en 15 min, 30 min, 1 h…), qué se ha hecho, el día y quién. Si el proyecto está entregado o no hay proyecto, se propone descontarlo del pack más antiguo que aún tenga horas, y avisa si se pasa. **Cronómetro**: se pone en marcha desde el resumen, un proyecto o un cliente; mientras cuenta sale una banda arriba en toda la app (también si se cierra la app, porque se guarda en el dispositivo). «Parar» abre *Apuntar tiempo* con lo contado; el cronómetro sigue hasta que se apunta, así que cerrar la ventana no pierde nada. **Tiempo** (desde el resumen): todo lo apuntado por mes, por cliente y por persona, y **CSV** para revisar horas o facturar.
  - Como en redes, cerrar una ventana (X, tocar fuera o Cancelar) no guarda nada, y no se guardan contraseñas, accesos ni datos personales: solo enlaces y notas de trabajo.
- **Estados** con los colores de siempre: pendiente → grabado → editado (cian) → programado (violeta) → subido (rosa). *Programado* es para lo que ya está programado en Instagram: no sale como retrasado, pero no cuenta como subido hasta que se marca. Las historias no se programan. Los reels se graban salvo que se marque «¿Hay que grabarlo? No» (ya está el contenido); las historias, solo si se marca que sí. Lo que no se graba va directo de pendiente a editado.

Funciona en móvil, tablet y escritorio. Tiene dos modos:

- **Compartido (Supabase)**: el equipo entra con su cuenta de Google y todos ven lo mismo en tiempo real. Ver [Trabajar en equipo](#trabajar-en-equipo-supabase).
- **Local**: si Supabase no está configurado, los datos se guardan solo en el navegador (localStorage).

---

## Ejecutar en local

Requisitos: [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install      # solo la primera vez
npm run dev      # abre http://localhost:5173
```

Otros comandos:

| Comando             | Qué hace                                            |
| ------------------- | --------------------------------------------------- |
| `npm test`          | Ejecuta los tests de la lógica (Vitest)             |
| `npm run build`     | Comprueba tipos y genera la versión final en `dist/` |
| `npm run preview`   | Sirve `dist/` para probar la versión final          |

## Desplegar en GitHub Pages

El despliegue es automático con GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)): cada `push` a `main` ejecuta los tests, construye la app y la publica.

1. Crea un repositorio en GitHub llamado **`SAOMEN`** (las mayúsculas importan). Si eliges otro nombre, cambia `NOMBRE_REPOSITORIO` en [vite.config.ts](vite.config.ts).
2. Sube el código:
   ```bash
   git remote add origin https://github.com/<tu-usuario>/SAOMEN.git
   git push -u origin main
   ```
3. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Espera a que termine la acción (pestaña *Actions*). La app quedará en `https://<tu-usuario>.github.io/SAOMEN/`.

> GitHub Pages gratuito necesita que el repositorio sea **público**. El código no contiene datos de clientes: están en Supabase (protegidos por la política de acceso) o en el navegador de cada persona.

## Trabajar en equipo (Supabase)

Para que varias personas escriban y vean lo mismo. El plan gratuito de Supabase no limita las lecturas ni las escrituras y da 500 MB de base de datos (la app gasta unos pocos MB al año).

**1. Crear el proyecto** (una vez)
1. Entra en <https://supabase.com/dashboard> → **New project**. Nombre `saomen`, región **West EU (Paris)** o **Central EU (Frankfurt)**. Genera la contraseña de la base de datos y guárdala (la app no la usa).
2. **SQL Editor → New query**: pega [supabase/esquema.sql](supabase/esquema.sql), cambia el email de la última línea por el tuyo y pulsa **Run**.

> **Proyectos creados antes de diciembre de 2026**: no vuelvas a pegar el esquema entero. Pega solo [supabase/actualizacion-1-solo-cambios.sql](supabase/actualizacion-1-solo-cambios.sql) y pulsa **Run** (se puede repetir sin problema). Sin ella la app funciona igual, pero descarga todo cada vez que se abre.
>
> **Proyectos creados antes del 11 de diciembre de 2026**: pega también [supabase/actualizacion-2-no-pisar-cambios.sql](supabase/actualizacion-2-no-pisar-cambios.sql) y pulsa **Run** (también se puede repetir). Con ella, al cambiar algo solo se envían los campos cambiados y Supabase los junta con lo que ya hay: si Lara cambia el copy y a tu móvil aún no le ha llegado, marcar «Subido» no le borra el copy. Sin ella la app funciona igual, pero envía el registro entero.

**2. Entrar con Google** (en Google Cloud, una vez)
1. En <https://console.cloud.google.com>, elige o crea un proyecto → **APIs y servicios → Pantalla de consentimiento de OAuth** (Google Auth Platform): tipo **Externo**, nombre «Saó», tu email. En *Público*, pulsa **Publicar app**.
2. **Clientes → Crear cliente → Aplicación web**. En *URI de redireccionamiento autorizados* pon `https://<ref>.supabase.co/auth/v1/callback`; lo encuentras en Supabase → **Authentication → Sign In / Providers → Google** como *Callback URL*.
3. Copia el **ID de cliente** y el **secreto**. Pégalos en Supabase → **Authentication → Sign In / Providers → Google** → activar → **Save**.
4. Supabase → **Authentication → URL Configuration**: *Site URL* `https://javier530g.github.io/SAOMEN/` y en *Redirect URLs* añade `https://javier530g.github.io/SAOMEN/` y `http://localhost:5173/`.

**3. Conectar la app**
- Supabase → **Project Settings → Data API / API Keys**: copia la *Project URL* y la clave *anon* / *publishable* y ponlas en [src/datos/supabaseConfig.ts](src/datos/supabaseConfig.ts) en lugar de `null`. Commit y push: GitHub Pages publica la nueva versión.

**4. Lista de personas con acceso**
- Supabase → **Table Editor → acceso → Insert row**: el email de Google de cada persona, **en minúsculas**. Para quitar a alguien, borra su fila. No hace falta tocar el código.

**5. Pasar los datos que ya tenías**
- **Desde Firebase** (la versión anterior): antes de publicar el cambio, en la app de siempre → **Ajustes → Copia de seguridad → Exportar**. Ya con Supabase, entra → **Ajustes → Copia de seguridad → Importar** ese `.json`.
- Si habías metido datos en modo local, entra con Google desde ese mismo navegador → **Ajustes → Cuenta → Subirlos a la nube**. Solo añade lo que no esté ya: no borra ni cambia nada de lo que hay en la nube.

La URL y la clave *anon* no son secretas: identifican el proyecto, pero quién puede leer y escribir lo decide la política de [supabase/esquema.sql](supabase/esquema.sql) con la tabla `acceso`. La clave **service_role** / *secret* sí es secreta: no la pongas nunca en el código.

> **Pausa por inactividad.** Supabase pausa los proyectos gratuitos que pasan **7 días sin usarse**. Para que no pase en vacaciones, la tarea de GitHub [Mantener Supabase despierto](.github/workflows/supabase-despierto.yml) hace una consulta mínima cada día. GitHub desactiva las tareas programadas de un repositorio que lleva **60 días sin cambios** (avisa por email); se reactiva en **Actions → Mantener Supabase despierto → Enable workflow**. Si aun así se pausara, en el panel de Supabase → **Restore project**; los datos no se pierden.

## Datos y copias de seguridad

- **Con Supabase**: los datos están en la nube y se ven desde cualquier dispositivo. Cada dispositivo guarda además una copia (IndexedDB), así que la app abre al momento y **funciona sin cobertura**: lo que se cambia se guarda en el dispositivo y se envía solo cuando vuelve la red (arriba sale «Sin conexión» mientras tanto). La primera vez en un dispositivo sí hace falta internet. Al cerrar sesión se borra la copia de ese dispositivo.
- **Para que no pese con los años**: al abrir solo se cargan los planes, los clientes, todo lo pendiente (aunque sea antiguo) y los meses desde hace 3 meses. Los meses más antiguos salen de la copia del dispositivo al abrirlos, al momento. Al volver a abrir la app, y cada minuto mientras está a la vista, primero se pregunta a Supabase solo *qué* ha cambiado (clave y hora, unos pocos bytes) y después se descarga entero solo lo que este dispositivo no tiene ya. Una vez al día se revisa la lista de todo lo que hay (sin los datos) y se baja lo que falte o se quita lo que ya no está; la descarga completa queda una vez al mes, por si acaso. Así lo que se descarga no crece con los años (el plan gratuito permite 5 GB al mes).
- **Si alguien no ve lo mismo**: la app se pone al día al volver a ella y cada minuto mientras está a la vista, aunque el tiempo real se haya cortado (móvil bloqueado, cambio de wifi). Si la sesión caduca o Supabase rechaza los cambios, sale un aviso rojo arriba. En **Ajustes → Cuenta → Sincronización** se ve el estado, cuándo se puso al día, los cambios sin enviar y la versión de la app; **Sincronizar ahora** lo envía todo y lo vuelve a descargar. Si la versión es más antigua que en otro dispositivo, hay que cerrar y volver a abrir la app.
- La parte web se carga entera al abrir (el tiempo de hace años también, porque los packs lo necesitan para saber lo que queda); son registros pequeños.
- **En modo local**: los datos se guardan **en este navegador**. Otro navegador u otro dispositivo empieza vacío.
- **Ajustes → Copia de seguridad** exporta e importa todo en un `.json`. Exporta una copia de vez en cuando también con Supabase, por si alguien borra algo por error. La app avisa si la última copia tiene más de 7 días. **Borrar todos los datos** (zona peligrosa) pide confirmarlo tres veces, cada una más seria: primero dice cuánto se borra; luego, en rojo, hay que marcar «Entiendo» y esperar 5 segundos (con un botón para exportar una copia ahí mismo); y por último, a pantalla completa, escribir BORRAR TODO. Cerrar en cualquier paso no borra nada.
- Si dos personas editan **la misma pieza a la vez**, se queda la última versión guardada.
- Por diseño **no se guardan datos sensibles** (teléfonos, emails, DNI, direcciones, datos bancarios). Solo nombre comercial, sector, color, plan y notas de trabajo. El doc mensual ya no está en Google Docs: es el mes de cada cliente en la app.

## Exportar

- **Google Calendar (.ics)**: desde el Calendario (respeta los filtros) o desde el mes de un cliente. En Google Calendar: *Configuración → Importar y exportar → Importar*. Conviene importarlo en un calendario propio («Saó contenido»). Cada pieza lleva un identificador fijo, así que al reimportar se actualiza en lugar de duplicarse.
- **CSV** para Excel o Google Sheets (separador `;`, con tildes correctas).
- **PDF para el cliente**: en el mes de un cliente, *Exportar → PDF para el cliente* descarga el PDF con el diseño de la plantilla (calendario, piezas, guiones y grabaciones).

## Estructura

```
src/
├─ modelo/      tipos.ts (modelo de datos) · catalogo.ts (textos, colores, campos)
├─ datos/       Repositorio.ts (interfaz) · RepositorioLocal.ts (localStorage) · RepositorioSupabase.ts
│               supabaseConfig.ts (configuración del proyecto o null)
│               migraciones.ts (validación/normalización) · semilla.ts
├─ estado/      Acceso (login con Google y elección de repositorio) · DatosProvider (estado global) · Trabajo (mes y ficha abierta) · useAccionesMes
├─ logica/      funciones puras con tests: generar/copiar mes, progreso, filtros, fechas
├─ exportar/    ics.ts · csv.ts · descargar.ts
├─ componentes/ calendario, tabla del mes, guiones, filtros, modal, menú…
├─ pantallas/   Calendario · Clientes · ClienteMes · Planes · Notas · Ajustes · FichaPieza · FichaEvento
├─ web/         parte web: Resumen · CalendarioWeb · Proyectos · Proyecto · ClientesWeb · ClienteWeb · Tiempo
│               ApuntarTiempo · FichaFechaWeb · Formularios · Cronometro · EstadoWeb (fichas abiertas y cronómetro)
└─ estilos/     CSS propio, mobile-first, con modo oscuro automático
```

### Capa de datos

Toda la app accede a los datos a través de la interfaz `Repositorio` ([src/datos/Repositorio.ts](src/datos/Repositorio.ts)). Hay dos implementaciones: localStorage y Supabase. En Supabase todo está en la tabla `documentos` (`espacio`, `coleccion`, `id`, `datos` en JSON): una fila por plan, cliente, mes, pieza, evento y nota (cada respuesta, la suya), y de la parte web por cliente web, proyecto, fecha, pack de horas y rato de tiempo apuntado (colecciones `clientesWeb`, `proyectos`, `fechasWeb`, `packs` y `tiempos`; no hizo falta tocar la base de datos para añadirlas), y los ajustes en la fila `config/ajustes`. Así el modelo puede crecer sin migraciones de tablas. Un disparador pone la hora del servidor en `actualizado` y la tabla `borrados` apunta lo que se elimina, para descargar solo los cambios. Qué se carga al abrir está en [src/datos/ventana.ts](src/datos/ventana.ts). [src/estado/Acceso.tsx](src/estado/Acceso.tsx) elige cuál usar; los componentes no saben de dónde vienen los datos.

## Decisiones principales

- **Planes por semana o por mes.** Los planes del estudio son semanales (Presencia 1, Crecimiento 2, Referente 3 publicaciones + 2 historias). Cada publicación puede ser reel, carrusel o publicación: se genera como reel y se cambia en la ficha, y al completar el mes cuenta igual sea del tipo que sea. Un mes tiene 4 o 5 semanas según el calendario: cuenta una semana si su jueves cae en el mes, igual que las semanas ISO.
- **Generar mes no borra nada.** Completa lo que falta según el plan; en el mes en curso, solo de hoy en adelante (lo de días pasados no se crea). Rehacer el mes desde cero es otra opción del menú y pide confirmación; en el mes en curso mantiene lo de días pasados.
- **Copiar un mes** pone cada pieza en el mismo día de la semana y la misma semana (el 2.º martes pasa al 2.º martes; si no hay 5.º, al 4.º).
- **Progreso**: «% hecho» es el avance de todo el mes; cada pieza cuenta por los pasos que lleva según su tipo (un reel editado va por la mitad: grabar, editar, programar, subir). Al lado, el % ya subido.
- **Un solo estado para todos los tipos** (pendiente → grabado → editado → programado → subido), como en el doc, con los pasos que no tocan ocultos en las historias. En carruseles y publicaciones se muestra como «Material listo» y «Diseñado». Al marcar *subido* se guarda la fecha real de subida.
- **Feed e historias por separado al mover.** Un día puede tener una publicación del feed (reel, carrusel o publicación) y una historia sin que choquen; «correr» desplaza solo las de su mismo grupo y nunca lo ya subido o programado.
- **Modelo de pieza plano.** Todos los tipos tienen todos los campos y *Ajustes* decide cuáles se ven. Así se puede cambiar una historia a reel sin perder lo escrito.
- **Rutas con `#`** (`/#/clientes`), para que GitHub Pages no dé 404 al recargar.

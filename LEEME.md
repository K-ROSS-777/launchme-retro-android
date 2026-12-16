LaunchME Retro para Android v1.0.0
==================================

*English: see README.md.*

LaunchME Retro es un lanzador de juegos retro gratuito para teléfonos y tabletas Android. Muestra tus juegos como una
biblioteca que recorres con el dedo o con un control, y juega los juegos de Super Nintendo con el emulador bsnes:
control en pantalla, soporte para controles, un menú de pausa, un punto guardado al que puedes volver y tiempo de
juego.

LaunchME es gratuito y nunca se venderá.

Sitio web: https://launchme-retro.vercel.app/es/

> LaunchME es un organizador y lanzador independiente de bibliotecas de juegos. Este software no incluye juegos
> comerciales, ROM con derechos de autor ni archivos BIOS propietarios de consolas.

Incluye cuatro juegos homebrew gratuitos de SNES, para que tengas algo que jugar desde el principio: Castle
Platformer, Pipes, Bat Cave y Pink Wall. Los hicieron sus autores y se comparten con sus propias licencias (ver abajo).


Lo que necesitas
----------------

- Android 7.0 o más reciente, en un dispositivo ARM de 64 bits (arm64-v8a: casi todos los teléfonos y tabletas de los
  últimos años).
- Alrededor de 30 MB de espacio libre.
- Un control es opcional: hay un control en pantalla. También funcionan los controles Bluetooth y USB.


Cómo instalarlo
---------------

LaunchME Retro no está en Google Play. Instalas el archivo APK desde la página oficial de versiones:
https://github.com/K-ROSS-777/launchme-retro-android/releases

1. En tu teléfono o tableta, abre la página de versiones y descarga `LaunchME-Retro-Android-1.0.0.apk`.
2. Abre el archivo descargado. Android pregunta si la app con la que lo descargaste (tu navegador o Archivos) puede
   instalar apps desconocidas. Permítelo para esa app, regresa y toca **Instalar**.
3. Google Play Protect puede decir que no conoce la app. LaunchME Retro está firmado por su autor, pero no está
   publicado en Google Play. Instálalo de todos modos solo si lo descargaste de la página oficial de arriba.

Para revisar el archivo antes de instalarlo, compara su SHA-256 con `LaunchME-Retro-Android-1.0.0.apk.sha256` en la
página de versiones.

Para actualizar, instala un APK más nuevo de la página de versiones encima de este: tus partidas guardadas y tu tiempo
de juego se conservan. Si desinstalas la app, se borran.


Cómo usarlo
-----------

- Toca un juego (o presiona **A** en un control) para jugarlo. **Y** lo marca como favorito.
- En un juego, el botón de pausa arriba a la izquierda, el botón **Atrás** del dispositivo o el botón **Guía** del
  control (o **Select + Start**) abre el menú: Continuar, Guardar aquí, Cargar punto guardado, Reiniciar juego,
  Guardar y salir.
- Los juegos que cierras con **Guardar y salir** aparecen en la fila **Continuar** con una imagen de donde te quedaste.
- El botón de engrane arriba a la derecha (o **Select** en un control) abre los Ajustes: idioma, imagen, sonidos,
  controles, estadísticas de juego, Acerca de y Licencias.
- El idioma sigue al de tu dispositivo (inglés o español). Cámbialo en Ajustes → Idioma.

LaunchME Retro no usa internet: ni siquiera pide acceso a internet. No tiene anuncios ni rastreo, y todo lo que guarda
se queda en tu dispositivo.


Licencias
---------

LaunchME Retro para Android es software libre: puedes compartirlo y modificarlo según los términos de la Licencia
Pública General de GNU v3.0 (`licenses/GPL-3.0.txt`). Su código fuente completo está en este repositorio:
https://github.com/K-ROSS-777/launchme-retro-android (cómo compilarlo, en inglés: `BUILDING.md`)

Está hecho con el núcleo bsnes, LibretroDroid y RadialGamePad (GPL), Capacitor (MIT), Android Jetpack y Kotlin
(Apache 2.0), e incluye los cuatro juegos homebrew. `THIRD-PARTY-NOTICES.md` enumera cada componente, su licencia y
dónde obtener su código fuente; los textos de las licencias están en la carpeta `licenses` y, en la app, en
Ajustes → Licencias.

Nintendo, Super Nintendo y SNES son marcas comerciales de Nintendo. Android es una marca comercial de Google LLC.
LaunchME no está hecho, respaldado ni patrocinado por Nintendo ni por Google.

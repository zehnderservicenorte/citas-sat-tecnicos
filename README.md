# Citas SAT · App de técnicos

App instalable en el móvil de los técnicos de Zehnder Service Norte. **Funciona sin cobertura**: todo se guarda en el móvil al instante (texto, marcas, medidas, firmas y fotos) y se sube solo cuando vuelve la señal.

- Dirección: https://zehnderservicenorte.github.io/citas-sat-tecnicos/
- Servidor: la WebApp de Apps Script de Citas SAT (`doPost` → `Tecnicos.gs`).
- Aquí solo hay código de pantallas. Ningún dato de clientes: los datos están en el Sheet y en Drive.

## Instalar en un móvil (Android, Chrome)
1. Abrir la dirección de arriba en Chrome.
2. Menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).
3. La primera vez: pegar el enlace de la WebApp (termina en `/exec`) y entrar con la contraseña de la hoja Usuarios.

## Qué hace (fase 1)
- **Mi día**: citas por día, trayectos que abren Google Maps, huecos libres y comida.
- **Mantenimiento**: Inicio (datos editables) · Revisión por bloques · Lecturas y certificado de rendimiento · Año 5 / limpieza de conductos · Fin (material, observaciones, resultado, firmas, envío) · Reparar ahora (valoración Zehnder / Norte, descuentos, aceptación y cobros).
- **Otros tipos de visita**: parte sencillo (observaciones, fotos y firma) hasta que tengan sus pantallas.
- **Informe PDF** generado en el propio móvil. Email al cliente y a administración al subir.

## Publicar cambios
Cada vez que se cambie un archivo, subir `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.

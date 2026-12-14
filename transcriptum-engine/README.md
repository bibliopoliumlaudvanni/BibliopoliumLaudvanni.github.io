# TRANSCRIPTUM Python Engine

Backend independiente para procesar el diccionario por tandas sin ejecutar OCR pesado en el teléfono.

## Estado actual

**Etapa 0.3 — OCR Tesseract por página y ejecución preparada para GitHub Actions.**

Incluye:
- API FastAPI para recibir un PDF y un DOCX.
- Cola persistente de trabajos en SQLite.
- Worker en segundo plano que recupera trabajos interrumpidos al reiniciar.
- Extracción de texto y bloques del PDF con PyMuPDF.
- Estimación geométrica experimental de columnas a partir de los espacios en blanco entre bloques; separa bloques que abarcan el ancho de página y conserva tanto el texto PDF original como el texto agrupado por columna.
- Lectura de párrafos, tablas y formato básico de runs del Word con python-docx.
- OCR Tesseract bajo demanda para páginas sin capa de texto, con palabras, coordenadas y confianza media.\n- Informe JSON de inspección.

La estimación de columnas todavía debe calibrarse contra páginas reales del diccionario; no se considera validada para reconstrucción automática.

Todavía NO incluye:
- Detección validada con el PDF original de las tres columnas (la heurística geométrica actual es experimental y necesita calibración con páginas reales).
- OCR todavía pendiente de calibración con páginas escaneadas reales; Tesseract es el primer motor de referencia.
- Alineación lexicográfica PDF–Word.
- Corrección automática ni generación del Word reconstruido.

## Ejecución local

```bash
cd transcriptum-engine
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export TRANSCRIPTUM_API_KEY="replace-with-a-long-random-secret"
uvicorn app.main:app --reload
```

La API escucha en `http://127.0.0.1:8000`. La comprobación de salud está en `/health`; la documentación interactiva en `/docs`.

## Datos y reanudación

Los documentos, SQLite y resultados se guardan bajo `TRANSCRIPTUM_DATA_DIR` (por defecto `./data`). En producción este directorio debe montarse sobre almacenamiento persistente. La cola vuelve a poner en espera los trabajos que estaban procesándose al reiniciar.

## Seguridad

Las rutas de carga, estado y descarga requieren `X-API-Key`. No se debe insertar la clave privada del servidor en JavaScript público. La integración con la interfaz necesitará autenticación de usuario segura antes de habilitar cargas desde GitHub Pages.

## Ejecución sin servidor permanente

El objetivo cambia a GitHub Actions bajo demanda para evitar un servidor de pago encendido permanentemente. La conexión segura con Dropbox, la retención de archivos y la descarga del DOCX final todavía deben implementarse.

## Próximas etapas

1. Probar esta base con páginas que tengan capa de texto y páginas escaneadas.
2. Incorporar detección de columnas y OCR en un módulo independiente, después de comparar motores.
3. Implementar alineación por lemas y secuencias.
4. Reconstruir el DOCX conservando estilos y estructura.
5. Integrar la interfaz web mediante autenticación segura.


## Ejecución manual por GitHub Actions (fase de inspección)

Se agregó el workflow `.github/workflows/transcriptum-batch.yml`. Una ejecución manual recibe un rango de 1 a 30 páginas, obtiene un token temporal de Dropbox mediante OAuth refresh token, descarga los dos documentos desde Dropbox, procesa una página por vez y publica `transcriptum-inspection.json` como artefacto de GitHub Actions durante 7 días.

Antes de ejecutarlo deben configurarse estos secretos del repositorio:
- `DROPBOX_APP_KEY`
- `DROPBOX_APP_SECRET`
- `DROPBOX_REFRESH_TOKEN`

Los secretos nunca se escriben en el código ni se muestran en los logs. Esta fase entrega una inspección estructurada, no el DOCX reconstruido. La autenticación Dropbox y las rutas deben validarse con los documentos reales antes del primer lote productivo.

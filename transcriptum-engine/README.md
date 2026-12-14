# TRANSCRIPTUM Python Engine

Backend independiente para procesar el diccionario por tandas sin ejecutar OCR pesado en el teléfono.

## Estado actual

**Etapa 0.1 — infraestructura y extracción inicial.**

Incluye:
- API FastAPI para recibir un PDF y un DOCX.
- Cola persistente de trabajos en SQLite.
- Worker en segundo plano que recupera trabajos interrumpidos al reiniciar.
- Extracción de texto y bloques del PDF con PyMuPDF.
- Estimación geométrica de columnas a partir de los espacios en blanco entre bloques, con orden de lectura por columna y bloques que abarcan el ancho de página separados.
- Lectura de párrafos, tablas y formato básico de runs del Word con python-docx.
- Informe JSON descargable de inspección.

Todavía NO incluye:
- Detección validada con el PDF original de las tres columnas (la heurística geométrica actual es experimental y necesita calibración con páginas reales).
- OCR Surya / PaddleOCR.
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

## Despliegue

La configuración de Render está en el `render.yaml` de la raíz del repositorio. El plan de cómputo y el disco persistente tienen costo; revisar el precio final en Render antes de crear el servicio.

## Próximas etapas

1. Probar esta base con páginas que tengan capa de texto y páginas escaneadas.
2. Incorporar detección de columnas y OCR en un módulo independiente, después de comparar motores.
3. Implementar alineación por lemas y secuencias.
4. Reconstruir el DOCX conservando estilos y estructura.
5. Integrar la interfaz web mediante autenticación segura.

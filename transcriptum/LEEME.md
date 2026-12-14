# TRANSCRIPTUM · motor de cotejo (experimental)

TRANSCRIPTUM importa el PDF y el DOCX desde Dropbox o desde el dispositivo y procesa ambos dentro del navegador.

## Flujo actual
1. Importar el PDF y el DOCX originales.
2. Extraer el texto digital del PDF página por página.
3. Aplicar OCR con Tesseract.js solo cuando una página contiene poco texto extraíble.
4. Extraer el texto del Word con Mammoth y analizar su estructura HTML.
5. Comparar frecuencias de términos normalizados y generar un informe de diferencias.
6. Descargar un DOCX de trabajo que conserva el paquete y el contenido original del Word, agregando un anexo con los resultados del cotejo.

## Advertencia esencial
El cotejo de frecuencias es una herramienta de detección preliminar, no una colación crítica ni una reconstrucción lexicográfica definitiva. Las diferencias pueden deberse a OCR, variantes, índices, repeticiones, encabezados o diferencias legítimas entre fuentes. No deben corregirse automáticamente sin verificación contextual.

El DOCX descargado en esta etapa es un **Word de trabajo**, no el diccionario final corregido. Se preserva el documento original y se añade un anexo; no se reescribe silenciosamente el cuerpo del diccionario. La reconstrucción de lemas, límites de entradas, referencias, griego, latín y estilos requiere etapas posteriores de segmentación, cotejo contextual y validación.

## Privacidad y almacenamiento
PDF.js, Tesseract.js, Mammoth.js, JSZip y docx.js se cargan desde CDN. Tesseract descarga modelos de idioma desde jsDelivr al necesitarlos. Los documentos se procesan localmente en el navegador; no se envían a un servidor propio de TRANSCRIPTUM. Los documentos guardados en IndexedDB permanecen en ese navegador y dispositivo.

## Límites
El procesamiento de un PDF de 1822 páginas puede tardar bastante y requiere memoria disponible en el dispositivo. Conviene mantener la aplicación abierta y no cambiar de pestaña durante OCR prolongado. Todavía no hay segmentación lexicográfica validada ni corrección automática fiable de entradas fusionadas o divididas.

## Muestra K
La muestra adjunta contiene una página escaneada tenue y una transcripción con 15 entradas. El informe de ejemplo es una calibración inicial, no una validación general.

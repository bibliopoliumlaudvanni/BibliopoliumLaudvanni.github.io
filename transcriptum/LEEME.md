# TRANSCRIPTUM WEB 0.4 (experimental)

Aplicación web móvil para cotejar un PDF original y una transcripción DOCX.

## Uso
1. Abrir TRANSCRIPTUM desde Chrome.
2. Seleccionar el PDF y el DOCX.
3. Elegir idiomas OCR y resolución.
4. Ejecutar el análisis y revisar discrepancias.
5. Descargar el borrador DOCX y el informe.

## OCR y privacidad
PDF.js, Tesseract.js, Mammoth.js y docx.js se cargan desde CDN. Tesseract.js descarga los modelos de idioma desde jsDelivr al ejecutar OCR. Se requiere Internet. Los documentos se procesan en el navegador y no se envían a un servidor de TRANSCRIPTUM.

## Límites
Versión experimental: la comparación es léxica aproximada; la detección de entradas fusionadas no está validada. El DOCX exportado es un borrador y puede no conservar estilos complejos, tablas, imágenes ni todos los formatos. El PDF es la fuente de autoridad: revisar siempre las lecturas dudosas.

## Muestra K
La muestra adjunta contiene una página escaneada tenue y una transcripción con 15 entradas. El informe de ejemplo está en `ejemplos/informe_muestra_K.txt`. No se detectaron entradas fusionadas; el corte «Kārŏ lus» se interpretó como continuidad de «Kārŏlus». Es una calibración inicial, no una validación general.

# TRANSCRIPTUM · motor de auditoría lexicográfica

TRANSCRIPTUM importa el PDF y el DOCX y procesa ambos localmente en el navegador.

## Motor incorporado
- Extrae texto digital del PDF página por página.
- Aplica Tesseract a páginas con muy poco texto extraíble.
- Inspecciona el XML del DOCX sin convertir el documento original a texto plano.
- Usa el primer tramo en negrita al comienzo de un párrafo como señal conservadora de lema.
- Busca coincidencias de lema en las páginas del PDF y distingue coincidencia de frase de coincidencia del primer término.
- Señala párrafos sin lema estructural y párrafos con varios tramos en negrita como candidatos que requieren revisión.
- Genera un DOCX de auditoría agregando un anexo al original. No reemplaza ni reescribe el cuerpo del diccionario y conserva los estilos originales.

## Límites que no deben confundirse con una reconstrucción terminada
La coincidencia de un lema no verifica la definición, las abreviaturas, las referencias, los diacríticos ni la integridad de la entrada. Un primer término coincidente es solo una pista de localización. La detección de varios tramos en negrita no demuestra que haya entradas fusionadas. El motor no inventa texto ni corrige automáticamente lecturas dudosas.

El Word descargado en esta etapa es un **documento de auditoría**, no el diccionario final reconstruido. La reconstrucción final exige revisar y resolver cada discrepancia contextual, segmentar entradas realmente fusionadas, cotejar contenido completo y verificar griego, latín, referencias y formato.

## Rendimiento y privacidad
El PDF completo de 1822 páginas puede tardar mucho en un teléfono y requerir memoria considerable. PDF.js, Tesseract.js, Mammoth.js y JSZip se cargan desde CDN. Tesseract descarga los modelos de idioma desde jsDelivr. Los documentos se procesan en el navegador; no se envían a un servidor propio de TRANSCRIPTUM.

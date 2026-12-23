import type { Locale } from './i18n';

export type HelpTopic = 'lyx' | 'latex' | 'html' | 'markdown' | 'docx' | 'odt' | 'pdf' | 'elpx' | 'zip';

interface HelpEntry {
  topic: HelpTopic;
  /** The extensions, or the name of the topic when it is not a format. */
  title: string;
  summary: string;
  points: string[];
}

/**
 * What to do before converting each format (ADR 0014). The notices shown when a
 * file is opened (file-needs.ts) give the same steps: change both together.
 */
export const FORMAT_HELP: Record<Locale, HelpEntry[]> = {
  es: [
    {
      topic: 'lyx',
      title: '.lyx',
      summary: 'Con imágenes, en un .zip',
      points: [
        'Un <code>.lyx</code> no lleva las imágenes dentro. Si tiene, crea un <code>.zip</code> con el <code>.lyx</code> y sus imágenes, y ábrelo aquí. Lo mismo si incluye otros documentos.',
        'En Windows, LyX crea ese <code>.zip</code> en Archivo → Exportar → Archivo LyX (zip). En Linux y Mac, esa opción hace un <code>.tar.gz</code>: descomprímelo y vuelve a comprimirlo como <code>.zip</code>.',
        'Las imágenes en <code>.eps</code> o <code>.pdf</code> no se admiten: pásalas antes a <code>.png</code>, <code>.jpg</code> o <code>.svg</code>.',
        'Si solo hay texto y fórmulas, abre el <code>.lyx</code> directamente.',
      ],
    },
    {
      topic: 'latex',
      title: '.tex',
      summary: 'Con imágenes o varios archivos, en un .zip',
      points: [
        'Si tiene imágenes o usa <code>\\input</code> o <code>\\include</code>, crea un <code>.zip</code> con toda la carpeta del proyecto y ábrelo aquí.',
        'En Overleaf, descarga el proyecto como <code>.zip</code> y ábrelo tal cual.',
        'Las imágenes en <code>.eps</code> o <code>.pdf</code> no se admiten: pásalas antes a <code>.png</code>, <code>.jpg</code> o <code>.svg</code>.',
      ],
    },
    {
      topic: 'html',
      title: '.html',
      summary: 'Con imágenes, en un .zip',
      points: [
        'Si guardas una página desde el navegador, elige «Página web, completa»: crea el <code>.html</code> y una carpeta con las imágenes. Comprime las dos cosas en un <code>.zip</code> y ábrelo aquí.',
        'Un sitio entero, como el que Google Takeout exporta de Google Sites, también se abre en un <code>.zip</code>: cada página del sitio será una página del proyecto.',
        'Las imágenes que están en Internet se quedan allí: solo se verán con conexión.',
      ],
    },
    {
      topic: 'markdown',
      title: '.md',
      summary: 'Con imágenes, en un .zip',
      points: [
        'Un <code>.md</code> no lleva las imágenes dentro. Si tiene, crea un <code>.zip</code> con el <code>.md</code> y sus imágenes, y ábrelo aquí.',
        'De cada <code>.zip</code> se convierte un solo <code>.md</code>.',
        'Los títulos (<code>#</code>, <code>##</code>) crean las páginas y los apartados.',
      ],
    },
    {
      topic: 'docx',
      title: '.docx',
      summary: 'Títulos con estilo y gráficos como imagen',
      points: [
        'Las páginas salen de los títulos: aplica «Título 1» a los apartados y «Título 2» a los subapartados (Inicio → Estilos). Poner el texto grande y en negrita no basta.',
        'Los gráficos y los SmartArt desaparecen. Corta cada uno y vuelve a pegarlo con Pegado especial → Imagen (PNG).',
        'Lo mismo con los dibujos <code>.emf</code> o <code>.wmf</code> y con las ecuaciones de versiones antiguas de Word. Las ecuaciones actuales sí se convierten.',
        'Un <code>.doc</code> hay que guardarlo antes como <code>.docx</code>. Un documento de Google se descarga en Archivo → Descargar → Microsoft Word.',
        'Quita la contraseña, si tiene.',
      ],
    },
    {
      topic: 'odt',
      title: '.odt',
      summary: 'Títulos con estilo y gráficos como imagen',
      points: [
        'Las páginas salen de los títulos: aplica «Título 1» a los apartados y «Título 2» a los subapartados (menú Estilos).',
        'Los gráficos pueden desaparecer: expórtalos como imagen <code>.png</code> y ponlos en lugar de los originales.',
        'Quita la contraseña, si tiene.',
      ],
    },
    {
      topic: 'pdf',
      title: '.pdf',
      summary: 'Escaneado, con OCR',
      points: [
        'Si está escaneado, marca «Aplicar OCR a las páginas escaneadas» en la ventana que se abre al convertir. Sin eso, cada página sale como una imagen.',
        'Se recupera el contenido, no el diseño. Si tienes el documento original, convierte ese: el resultado es mejor.',
        'Quita la contraseña, si tiene.',
        'Para convertir a <code>.pdf</code>, al guardar se abre la ventana de impresión: elige «Guardar como PDF».',
      ],
    },
    {
      topic: 'elpx',
      title: '.elpx · .elp',
      summary: 'Sin preparar nada',
      points: [
        'Se abren tal cual, con sus imágenes.',
        'Al pasar a <code>.docx</code>, <code>.odt</code>, <code>.pdf</code> o <code>.md</code>, los juegos y las actividades salen como ejercicios para hacer en papel, sin las respuestas. Unas pocas que solo funcionan en pantalla, como el puzle o el vídeo interactivo, se quedan fuera, y se avisa.',
        'Lo oculto y lo reservado al profesorado no sale si no marcas la casilla para incluirlo.',
        'Al pasar a <code>.md</code>, las imágenes se quedan fuera si no eliges incluirlas, por ejemplo en un <code>.zip</code>.',
      ],
    },
    {
      topic: 'zip',
      title: 'Cómo crear un .zip',
      summary: 'En Windows, Mac y Linux',
      points: [
        '<strong>Windows:</strong> selecciona los archivos, botón derecho y «Comprimir en… → Archivo ZIP» (en Windows 10, «Enviar a → Carpeta comprimida»).',
        '<strong>Mac:</strong> selecciona los archivos, botón derecho y «Comprimir».',
        '<strong>Linux:</strong> selecciona los archivos, botón derecho y «Comprimir», con el formato <code>.zip</code>.',
        'Los <code>.rar</code>, <code>.7z</code> y <code>.tar.gz</code> no se abren.',
      ],
    },
  ],
  ca: [
    {
      topic: 'lyx',
      title: '.lyx',
      summary: 'Amb imatges, en un .zip',
      points: [
        'Un <code>.lyx</code> no porta les imatges a dins. Si en té, crea un <code>.zip</code> amb el <code>.lyx</code> i les seves imatges, i obre’l aquí. El mateix si inclou altres documents.',
        'Al Windows, el LyX crea aquest <code>.zip</code> exportant el document com a arxiu LyX (zip) des del menú Fitxer. Al Linux i al Mac, aquesta opció fa un <code>.tar.gz</code>: descomprimeix-lo i torna’l a comprimir com a <code>.zip</code>.',
        'Les imatges en <code>.eps</code> o <code>.pdf</code> no s’admeten: passa-les abans a <code>.png</code>, <code>.jpg</code> o <code>.svg</code>.',
        'Si només hi ha text i fórmules, obre el <code>.lyx</code> directament.',
      ],
    },
    {
      topic: 'latex',
      title: '.tex',
      summary: 'Amb imatges o diversos fitxers, en un .zip',
      points: [
        'Si té imatges o fa servir <code>\\input</code> o <code>\\include</code>, crea un <code>.zip</code> amb tota la carpeta del projecte i obre’l aquí.',
        'A Overleaf, descarrega el projecte com a <code>.zip</code> i obre’l tal com és.',
        'Les imatges en <code>.eps</code> o <code>.pdf</code> no s’admeten: passa-les abans a <code>.png</code>, <code>.jpg</code> o <code>.svg</code>.',
      ],
    },
    {
      topic: 'html',
      title: '.html',
      summary: 'Amb imatges, en un .zip',
      points: [
        'Si deses una pàgina des del navegador, tria «Pàgina web, completa»: crea l’<code>.html</code> i una carpeta amb les imatges. Comprimeix les dues coses en un <code>.zip</code> i obre’l aquí.',
        'Un lloc sencer, com el que Google Takeout exporta de Google Sites, també s’obre en un <code>.zip</code>: cada pàgina del lloc serà una pàgina del projecte.',
        'Les imatges que són a Internet s’hi queden: només es veuran amb connexió.',
      ],
    },
    {
      topic: 'markdown',
      title: '.md',
      summary: 'Amb imatges, en un .zip',
      points: [
        'Un <code>.md</code> no porta les imatges a dins. Si en té, crea un <code>.zip</code> amb el <code>.md</code> i les seves imatges, i obre’l aquí.',
        'De cada <code>.zip</code> es converteix un sol <code>.md</code>.',
        'Els títols (<code>#</code>, <code>##</code>) creen les pàgines i els apartats.',
      ],
    },
    {
      topic: 'docx',
      title: '.docx',
      summary: 'Títols amb estil i gràfics com a imatge',
      points: [
        'Les pàgines surten dels títols: aplica «Títol 1» als apartats i «Títol 2» als subapartats (Inici → Estils). Posar el text gran i en negreta no n’hi ha prou.',
        'Els gràfics i els SmartArt desapareixen. Retalla cadascun i torna’l a enganxar amb Enganxament especial → Imatge (PNG).',
        'El mateix amb els dibuixos <code>.emf</code> o <code>.wmf</code> i amb les equacions de versions antigues del Word. Les equacions actuals sí que es converteixen.',
        'Un <code>.doc</code> s’ha de desar abans com a <code>.docx</code>. Un document de Google es descarrega a Fitxer → Baixa → Microsoft Word.',
        'Treu la contrasenya, si en té.',
      ],
    },
    {
      topic: 'odt',
      title: '.odt',
      summary: 'Títols amb estil i gràfics com a imatge',
      points: [
        'Les pàgines surten dels títols: aplica «Títol 1» als apartats i «Títol 2» als subapartats (menú Estils).',
        'Els gràfics poden desaparèixer: exporta’ls com a imatge <code>.png</code> i posa’ls en lloc dels originals.',
        'Treu la contrasenya, si en té.',
      ],
    },
    {
      topic: 'pdf',
      title: '.pdf',
      summary: 'Escanejat, amb OCR',
      points: [
        'Si està escanejat, marca «Aplicar OCR a les pàgines escanejades» a la finestra que s’obre en convertir. Sense això, cada pàgina surt com una imatge.',
        'Se’n recupera el contingut, no el disseny. Si tens el document original, converteix aquest: el resultat és millor.',
        'Treu la contrasenya, si en té.',
        'Per convertir a <code>.pdf</code>, en desar s’obre la finestra d’impressió: tria «Desa com a PDF».',
      ],
    },
    {
      topic: 'elpx',
      title: '.elpx · .elp',
      summary: 'Sense preparar res',
      points: [
        'S’obren tal com són, amb les seves imatges.',
        'En passar a <code>.docx</code>, <code>.odt</code>, <code>.pdf</code> o <code>.md</code>, els jocs i les activitats surten com a exercicis per fer en paper, sense les respostes. Unes poques que només funcionen en pantalla, com el trencaclosques o el vídeo interactiu, queden fora, i se n’avisa.',
        'El que està ocult i el que està reservat al professorat no surt si no marques la casella per incloure-ho.',
        'En passar a <code>.md</code>, les imatges queden fora si no tries incloure-les, per exemple en un <code>.zip</code>.',
      ],
    },
    {
      topic: 'zip',
      title: 'Com crear un .zip',
      summary: 'Al Windows, al Mac i al Linux',
      points: [
        '<strong>Windows:</strong> selecciona els fitxers, botó dret i «Comprimeix a… → Fitxer ZIP» (al Windows 10, «Envia a → Carpeta comprimida»).',
        '<strong>Mac:</strong> selecciona els fitxers, botó dret i «Comprimeix».',
        '<strong>Linux:</strong> selecciona els fitxers, botó dret i «Comprimeix», amb el format <code>.zip</code>.',
        'Els <code>.rar</code>, <code>.7z</code> i <code>.tar.gz</code> no s’obren.',
      ],
    },
  ],
  en: [
    {
      topic: 'lyx',
      title: '.lyx',
      summary: 'With images, in a .zip',
      points: [
        'A <code>.lyx</code> does not carry its images inside. If it has any, make a <code>.zip</code> with the <code>.lyx</code> and its images, and open it here. The same goes for child documents.',
        'On Windows, LyX makes that <code>.zip</code> in File → Export → LyX Archive (zip). On Linux and Mac, that option makes a <code>.tar.gz</code>: extract it and compress it again as a <code>.zip</code>.',
        'Images in <code>.eps</code> or <code>.pdf</code> are not supported: convert them to <code>.png</code>, <code>.jpg</code> or <code>.svg</code> first.',
        'If there is only text and formulas, open the <code>.lyx</code> itself.',
      ],
    },
    {
      topic: 'latex',
      title: '.tex',
      summary: 'With images or several files, in a .zip',
      points: [
        'If it has images or uses <code>\\input</code> or <code>\\include</code>, make a <code>.zip</code> with the whole project folder and open it here.',
        'In Overleaf, download the project as a <code>.zip</code> and open it as it is.',
        'Images in <code>.eps</code> or <code>.pdf</code> are not supported: convert them to <code>.png</code>, <code>.jpg</code> or <code>.svg</code> first.',
      ],
    },
    {
      topic: 'html',
      title: '.html',
      summary: 'With images, in a .zip',
      points: [
        'When you save a page from the browser, choose “Webpage, Complete”: it makes the <code>.html</code> and a folder with the images. Compress both into a <code>.zip</code> and open it here.',
        'A whole site, such as the one Google Takeout exports from Google Sites, is opened in a <code>.zip</code> too: each page of the site will be a page of the project.',
        'Images on the Internet stay there: they are only shown when online.',
      ],
    },
    {
      topic: 'markdown',
      title: '.md',
      summary: 'With images, in a .zip',
      points: [
        'A <code>.md</code> does not carry its images inside. If it has any, make a <code>.zip</code> with the <code>.md</code> and its images, and open it here.',
        'Only one <code>.md</code> is converted from each <code>.zip</code>.',
        'The headings (<code>#</code>, <code>##</code>) make the pages and sections.',
      ],
    },
    {
      topic: 'docx',
      title: '.docx',
      summary: 'Heading styles, and charts as images',
      points: [
        'The pages come from the headings: apply “Heading 1” to the sections and “Heading 2” to the subsections (Home → Styles). Large bold text is not enough.',
        'Charts and SmartArt disappear. Cut each one and paste it back with Paste Special → Picture (PNG).',
        'The same goes for <code>.emf</code> or <code>.wmf</code> drawings and for equations from old versions of Word. Current equations are converted.',
        'Save a <code>.doc</code> as <code>.docx</code> first. A Google document is downloaded in File → Download → Microsoft Word.',
        'Remove the password, if it has one.',
      ],
    },
    {
      topic: 'odt',
      title: '.odt',
      summary: 'Heading styles, and charts as images',
      points: [
        'The pages come from the headings: apply “Heading 1” to the sections and “Heading 2” to the subsections (Styles menu).',
        'Charts may disappear: export them as <code>.png</code> images and put them in place of the originals.',
        'Remove the password, if it has one.',
      ],
    },
    {
      topic: 'pdf',
      title: '.pdf',
      summary: 'Scanned, with OCR',
      points: [
        'If it is scanned, tick “Apply OCR to scanned pages” in the window that opens when converting. Without it, each page comes out as an image.',
        'The content is recovered, not the design. If you have the original document, convert that one: the result is better.',
        'Remove the password, if it has one.',
        'To convert to <code>.pdf</code>, the print window opens when you save: choose “Save as PDF”.',
      ],
    },
    {
      topic: 'elpx',
      title: '.elpx · .elp',
      summary: 'No preparation',
      points: [
        'They are opened as they are, with their images.',
        'In <code>.docx</code>, <code>.odt</code>, <code>.pdf</code> or <code>.md</code>, games and activities come out as exercises to do on paper, without the answers. A few that only work on screen, such as the puzzle or the interactive video, are left out, and you are told.',
        'What is hidden or kept for teachers is left out unless you tick the box to include it.',
        'In <code>.md</code>, images are left out unless you choose to include them, for example in a <code>.zip</code>.',
      ],
    },
    {
      topic: 'zip',
      title: 'How to make a .zip',
      summary: 'On Windows, Mac and Linux',
      points: [
        '<strong>Windows:</strong> select the files, right-click and choose “Compress to… → ZIP File” (on Windows 10, “Send to → Compressed folder”).',
        '<strong>Mac:</strong> select the files, right-click and choose “Compress”.',
        '<strong>Linux:</strong> select the files, right-click and compress them, in <code>.zip</code> format.',
        '<code>.rar</code>, <code>.7z</code> and <code>.tar.gz</code> files are not opened.',
      ],
    },
  ],
};

import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';

export interface InsigniaPDF {
  id_global?: string;
  microcredencial: string;
  area: string;
  png_baked_url?: string;
}

export interface DatosPerfilPDF {
  nombres: string;
  apellidos: string;
  carrera?: string;
  correo?: string;
  cedula?: string;
  telefono?: string;
  foto_url?: string;
  descripcion?: string;
  agrupar_insignias: boolean;
  insignias: InsigniaPDF[];
}

type ColorRGB = [number, number, number];

@Injectable({
  providedIn: 'root'
})
export class PdfPerfilServicio {
  // Paleta institucional ESPOCH basada en el escudo oficial
  private readonly rojoEspoch: ColorRGB = [185, 28, 28];
  private readonly verdeEspoch: ColorRGB = [30, 113, 69];
  private readonly textoPrincipal: ColorRGB = [38, 42, 51];
  private readonly textoSecundario: ColorRGB = [100, 116, 139];
  private readonly lineaSuave: ColorRGB = [226, 232, 240];
  private readonly colorVacio: ColorRGB = [148, 163, 184];

  private readonly rutaEscudoEspoch = 'escudo-espoch.png';

  // Textos institucionales únicos para mantener consistencia entre páginas
  private readonly tituloDocumento = 'PERFIL ACADÉMICO';
  private readonly nombreSistema = 'Sistema de Microcredenciales e Insignias Digitales';

  // Fecha de emisión del documento en curso, compartida por los membretes de todas las páginas
  private fechaEmision = '';

  /**
   * Genera y descarga el Perfil Académico en PDF con formato institucional ESPOCH.
   */
  async generarPdfPerfil(datos: DatosPerfilPDF): Promise<void> {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margenIzq = 18;
    const margenDer = 18;
    const margenInf = 24;
    const anchoUtil = pageWidth - margenIzq - margenDer;

    const nombreCompleto = `${datos.nombres || ''} ${datos.apellidos || ''}`.trim() || 'Sin nombre';
    const fechaEmision = this.formatearFechaActual();
    this.fechaEmision = fechaEmision;

    // Precargar escudo institucional para usarlo en el membrete de todas las páginas
    const escudo = await this.cargarImagenBase64ConDimensiones(this.rutaEscudoEspoch);

    // ── 1. Membrete institucional ESPOCH (Página 1) ──
    let y = this.dibujarMembretePrincipal(doc, escudo, fechaEmision, margenIzq, margenDer, pageWidth);

    // ── 2. Tarjeta de identificación del perfil (Foto + Nombre) ──
    y = await this.dibujarTarjetaIdentidad(doc, datos, nombreCompleto, margenIzq, anchoUtil, y);

    // ── 3. Columnas: Descripción y Datos personales ──
    y = await this.dibujarSeccionInformacion(doc, datos, margenIzq, margenDer, margenInf, pageWidth, pageHeight, anchoUtil, y, escudo, nombreCompleto);

    // ── 4. Separador institucional ──
    if (y + 30 > pageHeight - margenInf) {
      doc.addPage();
      y = this.dibujarMembreteCompacto(doc, escudo, nombreCompleto, margenIzq, margenDer, pageWidth);
    }
    y = this.dibujarSeparadorInstitucional(doc, margenIzq, pageWidth - margenDer, y);

    // ── 5. Competencias obtenidas ──
    if (y + 24 > pageHeight - margenInf) {
      doc.addPage();
      y = this.dibujarMembreteCompacto(doc, escudo, nombreCompleto, margenIzq, margenDer, pageWidth);
    }

    y = this.dibujarTituloSeccion(doc, 'Competencias obtenidas', margenIzq, y, 13.5);
    y += 4;

    const insignias = datos.insignias || [];

    if (insignias.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...this.colorVacio);
      doc.text('El usuario aún no ha seleccionado insignias para mostrar.', margenIzq, y);
    } else if (!datos.agrupar_insignias) {
      await this.dibujarInsigniasEnPDF(
        doc,
        insignias,
        margenIzq,
        margenDer,
        margenInf,
        anchoUtil,
        y,
        'Competencias obtenidas',
        undefined,
        escudo,
        nombreCompleto
      );
    } else {
      const grupos = this.agruparInsigniasPorArea(insignias);
      for (const grupo of grupos) {
        const altoItemEstimado = 39;
        if (y + 18 + altoItemEstimado > pageHeight - margenInf) {
          doc.addPage();
          y = this.dibujarMembreteCompacto(doc, escudo, nombreCompleto, margenIzq, margenDer, pageWidth);
          y = this.dibujarTituloSeccion(doc, 'Competencias obtenidas', margenIzq, y, 13.5);
          y += 4;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...this.textoPrincipal);
        doc.text(grupo.area, margenIzq, y);
        y += 2.5;
        doc.setDrawColor(...this.lineaSuave);
        doc.setLineWidth(0.35);
        doc.line(margenIzq, y, margenIzq + anchoUtil, y);
        y += 7;

        y = await this.dibujarInsigniasEnPDF(
          doc,
          grupo.insignias,
          margenIzq,
          margenDer,
          margenInf,
          anchoUtil,
          y,
          'Competencias obtenidas',
          grupo.area,
          escudo,
          nombreCompleto
        );
        y += 8;
      }
    }

    // ── 6. Pie de página institucional en todas las páginas ──
    this.dibujarPieDePagina(doc, margenIzq, margenDer, pageWidth, pageHeight);

    // Descargar
    const nombreArchivo = nombreCompleto !== 'Sin nombre'
      ? nombreCompleto.replace(/\s+/g, '_')
      : 'usuario';
    doc.save(`Perfil_Academico_${nombreArchivo}.pdf`);
  }

  /**
   * Dibuja el membrete institucional completo en la primera página.
   */
  private dibujarMembretePrincipal(
    doc: jsPDF,
    escudo: { base64: string; ancho: number; alto: number } | null,
    fechaEmision: string,
    margenIzq: number,
    margenDer: number,
    pageWidth: number,
    terceraLinea = 'Riobamba - Ecuador   |   "Saber para Ser"'
  ): number {
    // Cintillo superior bicolor institucional (rojo + verde ESPOCH)
    doc.setFillColor(...this.rojoEspoch);
    doc.rect(0, 0, pageWidth, 2.8, 'F');
    doc.setFillColor(...this.verdeEspoch);
    doc.rect(0, 2.8, pageWidth, 0.8, 'F');

    const yEscudo = 5.6;
    const altoEscudo = 15;
    let anchoEscudo = 15;

    if (escudo) {
      anchoEscudo = altoEscudo * (escudo.ancho / escudo.alto);
      doc.addImage(escudo.base64, 'PNG', margenIzq, yEscudo, anchoEscudo, altoEscudo);
    }

    const xTexto = margenIzq + (escudo ? anchoEscudo + 4 : 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...this.rojoEspoch);
    doc.text('ESCUELA SUPERIOR POLITÉCNICA DE CHIMBORAZO', xTexto, 10.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...this.textoPrincipal);
    doc.text(this.nombreSistema.toUpperCase(), xTexto, 14.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...this.textoSecundario);
    doc.text(terceraLinea, xTexto, 18);

    // Bloque derecho del membrete
    const xDerecha = pageWidth - margenDer;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...this.rojoEspoch);
    doc.text(this.tituloDocumento, xDerecha, 11.2, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...this.textoSecundario);
    doc.text(`Emitido: ${fechaEmision}`, xDerecha, 15.4, { align: 'right' });

    // Línea divisoria del membrete
    const yLinea = 23.5;
    doc.setDrawColor(...this.rojoEspoch);
    doc.setLineWidth(0.6);
    doc.line(margenIzq, yLinea, xDerecha, yLinea);

    doc.setDrawColor(...this.verdeEspoch);
    doc.setLineWidth(0.25);
    doc.line(margenIzq, yLinea + 0.9, xDerecha, yLinea + 0.9);

    return 29.5;
  }

  /**
   * Dibuja el membrete de las páginas siguientes: mismo diseño y tamaños que el de la
   * primera página, pero la tercera línea identifica al titular del perfil.
   */
  private dibujarMembreteCompacto(
    doc: jsPDF,
    escudo: { base64: string; ancho: number; alto: number } | null,
    nombreCompleto: string,
    margenIzq: number,
    margenDer: number,
    pageWidth: number
  ): number {
    this.dibujarMembretePrincipal(
      doc,
      escudo,
      this.fechaEmision,
      margenIzq,
      margenDer,
      pageWidth,
      `Titular: ${nombreCompleto}`
    );

    // Más aire bajo la doble línea porque aquí sigue directamente un título de sección
    return 35.5;
  }

  /**
   * Dibuja la tarjeta superior con la foto de perfil y el nombre completo del usuario.
   */
  private async dibujarTarjetaIdentidad(
    doc: jsPDF,
    datos: DatosPerfilPDF,
    nombreCompleto: string,
    margenIzq: number,
    anchoUtil: number,
    yInicio: number
  ): Promise<number> {
    // Bloque de identificación sobrio, sin fondo ni bordes de tarjeta
    const anchoFoto = 29;
    const altoFoto = anchoFoto * (53 / 44); // ≈ 34.9 mm (proporción de foto carné)
    const altoTarjeta = altoFoto;
    const xFoto = margenIzq;
    const yFoto = yInicio;

    let imgData: string | null = null;
    let isDefaultIcon = false;

    if (datos.foto_url) {
      try {
        imgData = await this.cargarImagenRecortada(datos.foto_url, 44, 53);
      } catch {
        imgData = null;
      }
    }

    if (!imgData) {
      const svgDefaultPath =
        'M11.967 1.752c-2.15.01-4.244.695-5.984 1.957a10.234 10.234 0 0 0-.126 16.493q.075.074.17.12a10.23 10.23 0 0 0 11.95 0a.8.8 0 0 0 .18-.13a10.235 10.235 0 0 0-.172-16.506a10.28 10.28 0 0 0-5.998-1.934zm0 3.76a4.16 4.16 0 0 1 3.878 2.534a4.14 4.14 0 0 1-.882 4.543A4.158 4.158 0 0 1 7.86 9.632a4.15 4.15 0 0 1 1.21-2.898a4.16 4.16 0 0 1 2.897-1.222m4.627 13.92a8.75 8.75 0 0 1-9.245 0a8 8 0 0 1-1.212-.9a7.1 7.1 0 0 1 2.144-2a7.23 7.23 0 0 1 7.382 0a7.1 7.1 0 0 1 2.143 2q-.563.506-1.212.9';
      const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24"><path fill="#CBD5E1" d="${svgDefaultPath}"/></svg>`;
      const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgContent)}`;
      imgData = await this.cargarImagenBase64(dataUri);
      isDefaultIcon = true;
    }

    if (isDefaultIcon) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...this.lineaSuave);
      doc.setLineWidth(0.3);
      doc.rect(xFoto, yFoto, anchoFoto, altoFoto, 'FD');
      const iconSize = 16;
      const xIcon = xFoto + (anchoFoto - iconSize) / 2;
      const yIcon = yFoto + (altoFoto - iconSize) / 2;
      if (imgData) doc.addImage(imgData, 'PNG', xIcon, yIcon, iconSize, iconSize);
    } else if (imgData) {
      doc.addImage(imgData, 'PNG', xFoto, yFoto, anchoFoto, altoFoto);
      doc.setDrawColor(...this.lineaSuave);
      doc.setLineWidth(0.3);
      doc.rect(xFoto, yFoto, anchoFoto, altoFoto, 'S');
    }

    // Nombre completo y subtítulo (sin repetir la carrera, que ya está en Datos personales)
    const xNombre = xFoto + anchoFoto + 8;
    const anchoMaxNombre = margenIzq + anchoUtil - xNombre;

    let fontSizeNombre = 20;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSizeNombre);
    let lineasNombre = doc.splitTextToSize(nombreCompleto, anchoMaxNombre);

    while (lineasNombre.length > 2 && fontSizeNombre > 13) {
      fontSizeNombre -= 1.5;
      doc.setFontSize(fontSizeNombre);
      lineasNombre = doc.splitTextToSize(nombreCompleto, anchoMaxNombre);
    }

    const altoLinea = fontSizeNombre * 0.3527;
    const espaciadoNombre = altoLinea * 1.22;
    const totalInsignias = (datos.insignias || []).length;
    // El titular elige qué insignias mostrar, por eso se presenta como una selección
    const subtitulo = totalInsignias === 0
      ? 'Sin insignias seleccionadas para mostrar'
      : totalInsignias === 1
        ? 'Selección de 1 insignia digital verificable'
        : `Selección de ${totalInsignias} insignias digitales verificables`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lineasSubtitulo = doc.splitTextToSize(subtitulo, anchoMaxNombre);
    const altoSubtitulo = Math.min(lineasSubtitulo.length, 2) * 4.2;

    const altoBloqueTotal = lineasNombre.length * espaciadoNombre + 3 + altoSubtitulo;
    let yTexto = yInicio + (altoTarjeta - altoBloqueTotal) / 2 + altoLinea;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSizeNombre);
    doc.setTextColor(...this.textoPrincipal);
    for (const linea of lineasNombre) {
      doc.text(linea, xNombre, yTexto);
      yTexto += espaciadoNombre;
    }

    yTexto += 1.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...this.textoSecundario);
    for (let i = 0; i < Math.min(lineasSubtitulo.length, 2); i++) {
      doc.text(lineasSubtitulo[i], xNombre, yTexto);
      yTexto += 4.2;
    }

    // Línea fina que cierra el bloque de identificación
    const yCierre = yInicio + altoTarjeta + 6;
    doc.setDrawColor(...this.lineaSuave);
    doc.setLineWidth(0.35);
    doc.line(margenIzq, yCierre, margenIzq + anchoUtil, yCierre);

    return yCierre + 10;
  }

  /**
   * Dibuja las columnas de Descripción y Datos personales con ajuste automático de líneas.
   */
  private async dibujarSeccionInformacion(
    doc: jsPDF,
    datos: DatosPerfilPDF,
    margenIzq: number,
    margenDer: number,
    margenInf: number,
    pageWidth: number,
    pageHeight: number,
    _anchoUtil: number,
    yInicio: number,
    escudo: { base64: string; ancho: number; alto: number } | null,
    nombreCompleto: string
  ): Promise<number> {
    let yLeft = this.dibujarTituloSeccion(doc, 'Descripción', margenIzq, yInicio, 12.5);
    const xRight = 110;
    let yRight = this.dibujarTituloSeccion(doc, 'Datos personales', xRight, yInicio, 12.5);

    const anchoColIzq = 84;
    const descripcionTexto = datos.descripcion && datos.descripcion.trim()
      ? datos.descripcion.trim()
      : 'El usuario aún no ha redactado su presentación académica.';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...(datos.descripcion && datos.descripcion.trim() ? this.textoPrincipal : this.colorVacio));

    const lineasDesc = doc.splitTextToSize(descripcionTexto, anchoColIzq);
    for (const linea of lineasDesc) {
      if (yLeft + 5 > pageHeight - margenInf) {
        doc.addPage();
        yLeft = this.dibujarMembreteCompacto(doc, escudo, nombreCompleto, margenIzq, margenDer, pageWidth);
        yLeft = this.dibujarTituloSeccion(doc, 'Descripción (continuación)', margenIzq, yLeft, 12.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(...this.textoPrincipal);
      }
      doc.text(linea, margenIzq, yLeft);
      yLeft += 4.6;
    }

    // Columna Derecha: Datos personales
    const colorIconoHex = '#b91c1c';
    const obtenerIconoDataURI = (svgPath: string) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24"><path fill="${colorIconoHex}" d="${svgPath}"/></svg>`;
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    };

    const iconCarrera = 'M12 2L0 9l12 7l10-5.833V17.5h2V9zM3.999 13.49V18a9.99 9.99 0 0 0 8 4A9.99 9.99 0 0 0 20 18v-4.509l-8 4.667z';
    const iconCorreo = 'M4 20q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h16q.825 0 1.413.588T22 6v12q0 .825-.587 1.413T20 20zm8.263-7.212q.137-.038.262-.113L19.6 8.25q.2-.125.3-.312t.1-.413q0-.5-.425-.75T18.7 6.8L12 11L5.3 6.8q-.45-.275-.875-.012T4 7.525q0 .25.1.438t.3.287l7.075 4.425q.125.075.263.113t.262.037t.263-.037';
    const iconCedula = 'M14 13h5v-2h-5zm0-3h5V8h-5zm-9 6h8v-.55q0-1.125-1.1-1.787T9 13t-2.9.663T5 15.45zm5.413-4.587Q11 10.825 11 10t-.587-1.412T9 8t-1.412.588T7 10t.588 1.413T9 12t1.413-.587M4 20q-.825 0-1.412-.587T2 18V6q0-.825.588-1.412T4 4h16q.825 0 1.413.588T22 6v12q0 .825-.587 1.413T20 20z';
    const iconTelefono = 'M21.963 18.855a2.74 2.74 0 0 1-.898 1.47a5.36 5.36 0 0 1-3.848 1.602h-.358a11.4 11.4 0 0 1-4.287-1.082c-.326-.153-.643-.296-1.02-.47A19.8 19.8 0 0 1 7.253 17.1a18.6 18.6 0 0 1-4.012-5.451A11.9 11.9 0 0 1 2.15 8.106a6.5 6.5 0 0 1 .418-3.808a7 7 0 0 1 1.174-1.48a2.3 2.3 0 0 1 1.634-.745a2.54 2.54 0 0 1 1.725.95c.47.52 1.02 1.02 1.52 1.55l.644.634c.38.333.615.802.653 1.306c.001.464-.17.911-.48 1.256a9 9 0 0 1-.622.694l-.215.225a1.15 1.15 0 0 0-.286.418c-.052.154-.07.318-.05.48c.164.444.421.848.755 1.184c.52.704 1.02 1.317 1.582 2.042a13.3 13.3 0 0 0 3.4 2.807c.123.1.27.167.428.194c.14.021.281 0 .408-.062a3.5 3.5 0 0 0 1.021-.826c.36-.444.882-.726 1.45-.787a2.04 2.04 0 0 1 1.46.623q.35.302.663.643l.306.327l.317.306c.193.194.377.368.56.572q.5.43.93.929c.293.374.441.842.418 1.317';

    const datosPerfil: { etiqueta: string; valor: string; iconUrl: string }[] = [];
    if (datos.carrera) datosPerfil.push({ etiqueta: 'Carrera:', valor: datos.carrera, iconUrl: obtenerIconoDataURI(iconCarrera) });
    if (datos.correo) datosPerfil.push({ etiqueta: 'Correo:', valor: datos.correo, iconUrl: obtenerIconoDataURI(iconCorreo) });
    if (datos.cedula) datosPerfil.push({ etiqueta: 'Cédula:', valor: datos.cedula, iconUrl: obtenerIconoDataURI(iconCedula) });
    if (datos.telefono) datosPerfil.push({ etiqueta: 'Teléfono:', valor: datos.telefono, iconUrl: obtenerIconoDataURI(iconTelefono) });

    const iconBase64s = await Promise.all(datosPerfil.map((d) => this.cargarImagenBase64(d.iconUrl)));

    for (let idx = 0; idx < datosPerfil.length; idx++) {
      const dato = datosPerfil[idx];
      const iconPng = iconBase64s[idx];

      if (iconPng) {
        doc.addImage(iconPng, 'PNG', xRight, yRight - 3.3, 3.8, 3.8);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...this.textoPrincipal);
      const xEtiqueta = xRight + 6;
      doc.text(dato.etiqueta, xEtiqueta, yRight);
      const anchoEtiqueta = doc.getTextWidth(dato.etiqueta);

      const xValor = xEtiqueta + anchoEtiqueta + 1.8;
      const anchoValorMax = Math.max(pageWidth - margenDer - xValor, 25);

      doc.setFont('helvetica', 'normal');
      const lineasValor = doc.splitTextToSize(String(dato.valor), anchoValorMax);
      for (let i = 0; i < lineasValor.length; i++) {
        doc.text(lineasValor[i], xValor, yRight + i * 4.4);
      }

      yRight += lineasValor.length * 4.4 + 3;
    }

    return Math.max(yLeft, yRight) + 5;
  }

  /**
   * Dibuja un título de sección en negro.
   */
  private dibujarTituloSeccion(
    doc: jsPDF,
    titulo: string,
    x: number,
    y: number,
    fontSize: number
  ): number {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSize);
    doc.setTextColor(0, 0, 0);
    doc.text(titulo, x, y);

    return y + 8;
  }

  /**
   * Dibuja la línea separadora institucional tipo trapecio rojo con detalle verde.
   */
  private dibujarSeparadorInstitucional(
    doc: jsPDF,
    xInicio: number,
    xFin: number,
    y: number
  ): number {
    const h = 2.2;
    const slant = 4;

    doc.setFillColor(...this.rojoEspoch);
    doc.rect(xInicio + slant, y, xFin - xInicio - 2 * slant, h, 'F');
    doc.triangle(xInicio, y, xInicio + slant, y, xInicio + slant, y + h, 'F');
    doc.triangle(xFin, y, xFin - slant, y, xFin - slant, y + h, 'F');

    doc.setDrawColor(...this.verdeEspoch);
    doc.setLineWidth(0.4);
    doc.line(xInicio + slant, y + h + 1, xFin - slant, y + h + 1);

    return y + 14;
  }

  /**
   * Dibuja las insignias en cuadrícula (imagen + nombre + hipervínculo verificable).
   */
  private async dibujarInsigniasEnPDF(
    doc: jsPDF,
    insignias: InsigniaPDF[],
    margenIzq: number,
    margenDer: number,
    margenInf: number,
    anchoUtil: number,
    yInicial: number,
    tituloSeccion: string,
    subtitulo: string | undefined,
    escudo: { base64: string; ancho: number; alto: number } | null,
    nombreCompleto: string
  ): Promise<number> {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const tamImg = 22;
    const altoTexto = 12;
    const altoItem = tamImg + altoTexto + 5;
    const anchoItem = 38;
    const cols = Math.floor(anchoUtil / anchoItem);
    const espHorizontal = cols > 1 ? (anchoUtil - cols * anchoItem) / (cols - 1) : 0;

    let y = yInicial;
    let col = 0;

    for (const insignia of insignias) {
      if (y + altoItem > pageHeight - margenInf) {
        doc.addPage();
        y = this.dibujarMembreteCompacto(doc, escudo, nombreCompleto, margenIzq, margenDer, pageWidth);
        col = 0;

        y = this.dibujarTituloSeccion(doc, tituloSeccion, margenIzq, y, 13.5);
        y += 4;

        if (subtitulo) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(11);
          doc.setTextColor(...this.textoPrincipal);
          doc.text(subtitulo, margenIzq, y);
          y += 2.5;
          doc.setDrawColor(...this.lineaSuave);
          doc.setLineWidth(0.35);
          doc.line(margenIzq, y, margenIzq + anchoUtil, y);
          y += 7;
        }
      }

      const xItem = margenIzq + col * (anchoItem + espHorizontal);

      try {
        const imgData = insignia.png_baked_url
          ? await this.cargarImagenBase64(insignia.png_baked_url)
          : null;
        if (imgData) {
          const xImg = xItem + (anchoItem - tamImg) / 2;
          doc.addImage(imgData, 'PNG', xImg, y, tamImg, tamImg);
        } else {
          this.dibujarPlaceholderInsignia(doc, xItem, y, anchoItem, tamImg);
        }
      } catch {
        this.dibujarPlaceholderInsignia(doc, xItem, y, anchoItem, tamImg);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...this.textoPrincipal);
      const nombreInsignia = insignia.microcredencial || 'Sin nombre';
      const lineasNombre = doc.splitTextToSize(nombreInsignia, anchoItem - 2);
      const lineasVisibles = Math.min(lineasNombre.length, 3);
      const yTexto = y + tamImg + 3.2;

      if (insignia.id_global) {
        const urlPublica = `${window.location.origin}/insignia/${insignia.id_global}`;
        const altoAreaLink = tamImg + 3.2 + lineasVisibles * 3.4;
        doc.link(xItem, y, anchoItem, altoAreaLink, { url: urlPublica });
      }

      for (let i = 0; i < lineasVisibles; i++) {
        doc.text(lineasNombre[i], xItem + anchoItem / 2, yTexto + i * 3.4, { align: 'center' });
      }

      col++;
      if (col >= cols) {
        col = 0;
        y += altoItem;
      }
    }

    if (col > 0) {
      y += altoItem;
    }

    return y;
  }

  private dibujarPlaceholderInsignia(
    doc: jsPDF,
    xItem: number,
    y: number,
    anchoItem: number,
    tamImg: number
  ): void {
    const xImg = xItem + (anchoItem - tamImg) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(xImg, y, tamImg, tamImg);
  }

  /**
   * Dibuja el pie de página institucional con numeración en todas las páginas.
   */
  private dibujarPieDePagina(
    doc: jsPDF,
    margenIzq: number,
    margenDer: number,
    pageWidth: number,
    pageHeight: number
  ): void {
    const paginas = (doc as any).internal.getNumberOfPages();
    const xFin = pageWidth - margenDer;

    for (let i = 1; i <= paginas; i++) {
      doc.setPage(i);

      doc.setFillColor(255, 255, 255);
      doc.rect(0, pageHeight - 17, pageWidth, 17, 'F');

      doc.setDrawColor(...this.verdeEspoch);
      doc.setLineWidth(0.3);
      doc.line(margenIzq, pageHeight - 15.8, xFin, pageHeight - 15.8);

      doc.setDrawColor(...this.rojoEspoch);
      doc.setLineWidth(0.6);
      doc.line(margenIzq, pageHeight - 15, xFin, pageHeight - 15);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...this.textoSecundario);
      doc.text(`Escuela Superior Politécnica de Chimborazo  •  ${this.nombreSistema}`, margenIzq, pageHeight - 10.5);
      doc.text(`Página ${i} de ${paginas}`, xFin, pageHeight - 10.5, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...this.colorVacio);
      doc.text(
        'Documento generado electrónicamente — Haga clic en cualquier insignia para verificar su autenticidad.',
        margenIzq,
        pageHeight - 6.5
      );
      doc.text('Riobamba - Ecuador', xFin, pageHeight - 6.5, { align: 'right' });
    }
  }

  private agruparInsigniasPorArea(insignias: InsigniaPDF[]): { area: string; insignias: InsigniaPDF[] }[] {
    const agrupado = new Map<string, InsigniaPDF[]>();
    for (const ins of insignias) {
      const area = ins.area || 'Sin área';
      if (!agrupado.has(area)) {
        agrupado.set(area, []);
      }
      agrupado.get(area)!.push(ins);
    }
    return Array.from(agrupado.entries()).map(([area, lista]) => ({ area, insignias: lista }));
  }

  private formatearFechaActual(): string {
    const ahora = new Date();
    const dia = String(ahora.getDate()).padStart(2, '0');
    const mes = String(ahora.getMonth() + 1).padStart(2, '0');
    const anio = ahora.getFullYear();
    return `${dia}/${mes}/${anio}`;
  }

  private cargarImagenBase64(url: string): Promise<string | null> {
    return new Promise((resolve) => {
      if (!url) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private cargarImagenBase64ConDimensiones(url: string): Promise<{ base64: string; ancho: number; alto: number } | null> {
    return new Promise((resolve) => {
      if (!url) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            resolve({
              base64: canvas.toDataURL('image/png'),
              ancho: img.naturalWidth,
              alto: img.naturalHeight
            });
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private cargarImagenRecortada(url: string, ratioAncho: number, ratioAlto: number): Promise<string | null> {
    return new Promise((resolve) => {
      if (!url) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const targetRatio = ratioAncho / ratioAlto;
          const imgRatio = img.naturalWidth / img.naturalHeight;

          let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;

          if (imgRatio > targetRatio) {
            sw = img.naturalHeight * targetRatio;
            sx = (img.naturalWidth - sw) / 2;
          } else {
            sh = img.naturalWidth / targetRatio;
            sy = (img.naturalHeight - sh) / 2;
          }

          const canvas = document.createElement('canvas');
          canvas.width = sw;
          canvas.height = sh;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
            resolve(canvas.toDataURL('image/png'));
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }
}

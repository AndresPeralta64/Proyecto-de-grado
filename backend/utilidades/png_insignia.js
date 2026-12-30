const extractChunks = require('png-chunks-extract');
const encodeChunks = require('png-chunks-encode');

// Open Badges 3.0 exige un bloque iTXt con esta palabra clave y el JSON de la credencial sin comprimir
const PALABRA_CLAVE_OB3 = 'openbadgecredential';
// Palabra clave de Open Badges 2.0, usada por las insignias emitidas antes de la corrección
const PALABRA_CLAVE_OB2 = 'openbadges';

const obtenerPalabraClave = (bloque) => {
  const datos = Buffer.from(bloque.data);
  const fin = datos.indexOf(0);
  return fin < 0 ? null : datos.toString('latin1', 0, fin);
};

const esBloqueCredencial = (bloque) =>
  ['tEXt', 'zTXt', 'iTXt'].includes(bloque.name) &&
  [PALABRA_CLAVE_OB3, PALABRA_CLAVE_OB2].includes(obtenerPalabraClave(bloque));

/**
 * Incrusta una credencial Open Badges 3.0 en una imagen PNG (badge baking).
 * Si la imagen ya contenía una credencial, la reemplaza.
 * @param {Buffer} bufferPng - Imagen PNG de la insignia.
 * @param {Object} credencial - Credencial JSON-LD firmada.
 * @returns {Buffer} PNG con la credencial incrustada.
 */
const incrustarCredencialEnPng = (bufferPng, credencial) => {
  const bloques = extractChunks(bufferPng).filter((bloque) => !esBloqueCredencial(bloque));

  const datos = Buffer.concat([
    Buffer.from(PALABRA_CLAVE_OB3, 'latin1'),
    // Separador, sin compresión (indicador y método), idioma vacío y palabra clave traducida vacía
    Buffer.from([0, 0, 0, 0, 0]),
    Buffer.from(JSON.stringify(credencial), 'utf8')
  ]);

  // El bloque debe ir antes de IEND, que siempre es el último
  bloques.splice(-1, 0, { name: 'iTXt', data: datos });
  return Buffer.from(encodeChunks(bloques));
};

module.exports = {
  incrustarCredencialEnPng
};

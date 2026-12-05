const cacheDocumentos = new Map();
const promesasEnCurso = new Map();

const TIMEOUT_DESCARGA_MS = 15000;

/**
 * Descarga un documento JSON-LD usando el fetch nativo de Node.js y lo almacena en caché.
 * @param {string} url - URL del contexto o documento JSON-LD.
 * @returns {Promise<{contextUrl: null, documentUrl: string, textoJson: string}>}
 */
const descargarYCachear = async (url) => {
  const respuesta = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/ld+json, application/json',
      'User-Agent': 'espoch-microcredenciales-jsonld/1.0'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_DESCARGA_MS)
  });

  if (!respuesta.ok) {
    throw new Error(`Error HTTP ${respuesta.status} al descargar el contexto JSON-LD: ${url}`);
  }

  const textoJson = await respuesta.text();
  // Validar que sea JSON válido antes de guardarlo en caché
  JSON.parse(textoJson);

  const entrada = {
    contextUrl: null,
    documentUrl: respuesta.url || url,
    textoJson
  };

  cacheDocumentos.set(url, entrada);
  if (entrada.documentUrl !== url) {
    cacheDocumentos.set(entrada.documentUrl, entrada);
  }

  return entrada;
};

/**
 * Cargador de documentos JSON-LD compatible con Node.js 26+ usando fetch nativo
 * y caché en memoria con deduplicación de peticiones concurrentes.
 * @param {string} url - URL solicitada por jsonld.
 * @returns {Promise<{contextUrl: null, documentUrl: string, document: Object}>}
 */
const cargadorJsonLd = async (url) => {
  if (typeof url !== 'string' || (!url.startsWith('https://') && !url.startsWith('http://'))) {
    throw new Error(`Esquema de URL no soportado para contexto JSON-LD: ${url}`);
  }

  const enCache = cacheDocumentos.get(url);
  if (enCache) {
    return {
      contextUrl: enCache.contextUrl,
      documentUrl: enCache.documentUrl,
      document: JSON.parse(enCache.textoJson)
    };
  }

  let promesa = promesasEnCurso.get(url);
  if (!promesa) {
    promesa = descargarYCachear(url).finally(() => {
      promesasEnCurso.delete(url);
    });
    promesasEnCurso.set(url, promesa);
  }

  const entrada = await promesa;
  return {
    contextUrl: entrada.contextUrl,
    documentUrl: entrada.documentUrl,
    document: JSON.parse(entrada.textoJson)
  };
};

/**
 * Limpia la caché en memoria de contextos JSON-LD (útil para pruebas).
 */
const limpiarCacheJsonLd = () => {
  cacheDocumentos.clear();
  promesasEnCurso.clear();
};

module.exports = {
  cargadorJsonLd,
  limpiarCacheJsonLd
};

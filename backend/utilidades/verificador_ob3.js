const crypto = require('crypto');
const bs58 = require('bs58');
const jsonld = require('jsonld');
const { cargadorJsonLd } = require('./cargador_jsonld');

const CONTEXTO_CREDENTIAL_V2 = 'https://www.w3.org/ns/credentials/v2';
const CONTEXTOS_OB3 = [
  'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json',
  'https://purl.imsglobal.org/spec/ob/v3p0/context.json'
];

const esFechaValida = (valor) => typeof valor === 'string' && !Number.isNaN(Date.parse(valor));

const contieneValor = (lista, esperado) =>
  Array.isArray(lista) ? lista.includes(esperado) : lista === esperado;

/**
 * Valida que una aserción cumpla la estructura requerida por el estándar Open Badges 3.0 (VC v2).
 * @param {Object} assertion - Documento JSON-LD de la insignia.
 * @returns {{valido: boolean, errores: string[]}}
 */
const validarEstructuraOB3 = (assertion) => {
  const errores = [];

  if (!assertion || typeof assertion !== 'object' || Array.isArray(assertion)) {
    return { valido: false, errores: ['El documento JSON-LD está vacío o no es un objeto válido.'] };
  }

  const contextos = Array.isArray(assertion['@context']) ? assertion['@context'] : [assertion['@context']];
  if (!contextos.includes(CONTEXTO_CREDENTIAL_V2)) {
    errores.push('Falta el contexto W3C Verifiable Credentials v2.');
  }
  if (!CONTEXTOS_OB3.some((ctx) => contextos.includes(ctx))) {
    errores.push('Falta el contexto oficial de Open Badges 3.0.');
  }

  if (typeof assertion.id !== 'string' || assertion.id.trim() === '') {
    errores.push('Falta el identificador (id) de la credencial.');
  }

  if (!contieneValor(assertion.type, 'VerifiableCredential') || !contieneValor(assertion.type, 'OpenBadgeCredential')) {
    errores.push('El campo type debe incluir VerifiableCredential y OpenBadgeCredential.');
  }

  const issuer = assertion.issuer;
  const issuerId = typeof issuer === 'string' ? issuer : issuer?.id;
  if (typeof issuerId !== 'string' || issuerId.trim() === '') {
    errores.push('Falta el identificador del emisor (issuer.id).');
  } else if (typeof issuer === 'object') {
    if (!contieneValor(issuer.type, 'Profile')) {
      errores.push('El emisor debe incluir el tipo Profile.');
    }
    if (typeof issuer.name !== 'string' || issuer.name.trim() === '') {
      errores.push('Falta el nombre del emisor (issuer.name).');
    }
  }

  if (!esFechaValida(assertion.validFrom)) {
    errores.push('El campo validFrom no tiene una fecha ISO 8601 válida.');
  }

  const sujeto = assertion.credentialSubject;
  if (!sujeto || typeof sujeto !== 'object') {
    errores.push('Falta credentialSubject.');
  } else {
    if (typeof sujeto.id !== 'string' || sujeto.id.trim() === '') {
      errores.push('Falta el identificador del receptor (credentialSubject.id).');
    }
    if (!contieneValor(sujeto.type, 'AchievementSubject')) {
      errores.push('credentialSubject.type debe incluir AchievementSubject.');
    }

    const logro = sujeto.achievement;
    if (!logro || typeof logro !== 'object') {
      errores.push('Falta credentialSubject.achievement.');
    } else {
      if (typeof logro.id !== 'string' || logro.id.trim() === '') {
        errores.push('Falta achievement.id.');
      }
      if (!contieneValor(logro.type, 'Achievement')) {
        errores.push('achievement.type debe incluir Achievement.');
      }
      if (typeof logro.name !== 'string' || logro.name.trim() === '') {
        errores.push('Falta achievement.name.');
      }
      if (typeof logro.description !== 'string' || logro.description.trim() === '') {
        errores.push('Falta achievement.description.');
      }
      const tieneCriterio = logro.criteria && (
        (typeof logro.criteria.narrative === 'string' && logro.criteria.narrative.trim() !== '') ||
        (typeof logro.criteria.id === 'string' && logro.criteria.id.trim() !== '')
      );
      if (!tieneCriterio) {
        errores.push('Falta achievement.criteria (narrative o id).');
      }
    }
  }

  const pruebas = Array.isArray(assertion.proof) ? assertion.proof : (assertion.proof ? [assertion.proof] : []);
  if (pruebas.length === 0) {
    errores.push('Falta la prueba criptográfica (proof).');
  } else {
    const prueba = pruebas[0];
    if (prueba.type !== 'DataIntegrityProof') {
      errores.push('proof.type debe ser DataIntegrityProof.');
    }
    if (prueba.cryptosuite !== 'eddsa-rdfc-2022') {
      errores.push('proof.cryptosuite debe ser eddsa-rdfc-2022.');
    }
    if (prueba.proofPurpose !== 'assertionMethod') {
      errores.push('proof.proofPurpose debe ser assertionMethod.');
    }
    if (!esFechaValida(prueba.created)) {
      errores.push('proof.created no es una fecha válida.');
    }
    if (typeof prueba.verificationMethod !== 'string' || prueba.verificationMethod.trim() === '') {
      errores.push('Falta proof.verificationMethod.');
    }
    if (typeof prueba.proofValue !== 'string' || !prueba.proofValue.startsWith('z') || prueba.proofValue.length < 10) {
      errores.push('proof.proofValue no tiene formato multibase base58btc válido.');
    }
  }

  return { valido: errores.length === 0, errores };
};

/**
 * Verifica la firma EdDSA (Ed25519 / eddsa-rdfc-2022) de una aserción JSON-LD usando la clave pública institucional.
 * @param {Object} assertion - Documento JSON-LD firmado.
 * @param {Object} clavePublicaJwk - Clave pública Ed25519 en formato JWK.
 * @returns {Promise<{valida: boolean, razon?: string}>}
 */
const verificarFirmaEd25519 = async (assertion, clavePublicaJwk) => {
  try {
    if (!clavePublicaJwk || clavePublicaJwk.kty !== 'OKP' || clavePublicaJwk.crv !== 'Ed25519') {
      return { valida: false, razon: 'Clave pública institucional Ed25519 no disponible o inválida.' };
    }

    const pruebas = Array.isArray(assertion.proof) ? assertion.proof : (assertion.proof ? [assertion.proof] : []);
    const prueba = pruebas[0];
    if (!prueba || typeof prueba.proofValue !== 'string' || !prueba.proofValue.startsWith('z')) {
      return { valida: false, razon: 'No se encontró un proofValue válido.' };
    }

    const documentoSinPrueba = { ...assertion };
    delete documentoSinPrueba.proof;

    const opcionesPrueba = {
      '@context': assertion['@context'],
      ...prueba
    };
    delete opcionesPrueba.proofValue;

    const [docCanon, proofCanon] = await Promise.all([
      jsonld.normalize(documentoSinPrueba, {
        algorithm: 'URDNA2015',
        format: 'application/n-quads',
        documentLoader: cargadorJsonLd
      }),
      jsonld.normalize(opcionesPrueba, {
        algorithm: 'URDNA2015',
        format: 'application/n-quads',
        documentLoader: cargadorJsonLd
      })
    ]);

    const hashDoc = crypto.createHash('sha256').update(docCanon).digest();
    const hashProof = crypto.createHash('sha256').update(proofCanon).digest();
    const datosFirmados = Buffer.concat([hashProof, hashDoc]);

    const firmaBuffer = Buffer.from(bs58.decode(prueba.proofValue.slice(1)));
    const llavePublica = crypto.createPublicKey({ key: clavePublicaJwk, format: 'jwk' });
    const valida = crypto.verify(null, datosFirmados, llavePublica, firmaBuffer);

    return valida
      ? { valida: true }
      : { valida: false, razon: 'La firma criptográfica Ed25519 no coincide con la clave pública de la ESPOCH.' };
  } catch (error) {
    return { valida: false, razon: error.message || 'Error al verificar la firma criptográfica.' };
  }
};

/**
 * Ejecuta la validación integral (estándar Open Badges 3.0 + autenticidad criptográfica institucional).
 * @param {Object} assertion - Documento JSON-LD de la insignia.
 * @param {Object} clavePublicaJwk - Clave pública Ed25519 institucional en formato JWK.
 * @returns {Promise<{cumpleOB3: boolean, firmaValida: boolean, erroresOB3: string[], razonFirma?: string}>}
 */
const verificarAssertionOB3 = async (assertion, clavePublicaJwk) => {
  const resultadoOB3 = validarEstructuraOB3(assertion);
  if (!resultadoOB3.valido) {
    return {
      cumpleOB3: false,
      firmaValida: false,
      erroresOB3: resultadoOB3.errores,
      razonFirma: 'No se verificó la firma porque la estructura Open Badges 3.0 es inválida.'
    };
  }

  const issuerId = typeof assertion.issuer === 'string' ? assertion.issuer : assertion.issuer?.id;
  const prueba = Array.isArray(assertion.proof) ? assertion.proof[0] : assertion.proof;
  const perteneceAEspoch =
    typeof issuerId === 'string' &&
    issuerId.includes('/api/public/issuer') &&
    typeof prueba?.verificationMethod === 'string' &&
    prueba.verificationMethod.includes('/api/public/issuer#key-1');

  if (!perteneceAEspoch) {
    return {
      cumpleOB3: true,
      firmaValida: false,
      erroresOB3: [],
      razonFirma: 'El identificador del emisor no corresponde a la ESPOCH.'
    };
  }

  const resultadoFirma = await verificarFirmaEd25519(assertion, clavePublicaJwk);
  return {
    cumpleOB3: true,
    firmaValida: resultadoFirma.valida,
    erroresOB3: [],
    razonFirma: resultadoFirma.razon
  };
};

module.exports = {
  validarEstructuraOB3,
  verificarFirmaEd25519,
  verificarAssertionOB3
};

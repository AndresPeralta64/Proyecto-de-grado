const { consultar } = require('../servicios/base_datos');
const crypto = require('crypto');
const bs58 = require('bs58');
const { cifrarAES, descifrarAES } = require('../servicios/servicio_criptografia');

/**
 * Obtiene o genera las claves Ed25519 para la firma de insignias (EdDSA)
 */
const obtenerClaves = async () => {
  const query = 'SELECT emisor_url, clave_publica, clave_privada, creado_en, ultima_actualizacion FROM configuracion_sistema LIMIT 1';
  const res = await consultar(query);

  if (res.rows.length > 0) {
    const config = res.rows[0];
    try {
      // Parsea la publica también ya que ahora guardamos stringified JWK
      if (typeof config.clave_publica === 'string') {
        config.clave_publica = JSON.parse(config.clave_publica);
      }
      // Descifrar la clave privada para uso en memoria
      config.clave_privada = descifrarAES(config.clave_privada, true); // esObjeto = true
    } catch (e) {
      console.warn('Advertencia: No se pudo descifrar la clave privada. Quizá no estaba cifrada o el formato es incorrecto.');
    }
    return config;
  }

  // Si no hay configuración, generar las claves Ed25519
  console.log('Generando par de claves Ed25519 para la firma de insignias...');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: {
      format: 'jwk'
    },
    privateKeyEncoding: {
      format: 'jwk'
    }
  });

  const puerto = process.env.PORT || 3000;
  const emisorUrl = process.env.URL_BACKEND || `http://localhost:${puerto}`;

  // Cifrar la clave privada antes de guardarla en la BD
  const clavePrivadaCifrada = cifrarAES(privateKey);

  const insertQuery = `
    INSERT INTO configuracion_sistema (emisor_url, clave_publica, clave_privada)
    VALUES ($1, $2, $3)
    RETURNING emisor_url, clave_publica, clave_privada, creado_en, ultima_actualizacion
  `;

  const { rows } = await consultar(insertQuery, [emisorUrl, JSON.stringify(publicKey), clavePrivadaCifrada]);
  
  return {
    emisor_url: emisorUrl,
    clave_publica: publicKey,
    clave_privada: privateKey, // En memoria se retorna sin cifrar para poder firmar
    creado_en: rows[0].creado_en,
    ultima_actualizacion: rows[0].ultima_actualizacion
  };
};

/**
 * Convierte una clave pública Ed25519 de JWK a Multikey (publicKeyMultibase, base58btc)
 */
const convertirJwkAMultibase = (clavePublicaJwk) => {
  const prefijoEd25519 = Buffer.from([0xed, 0x01]);
  const bytesClave = Buffer.from(clavePublicaJwk.x, 'base64url');
  return 'z' + bs58.encode(Buffer.concat([prefijoEd25519, bytesClave]));
};

module.exports = {
  convertirJwkAMultibase,
  obtenerClaves
};

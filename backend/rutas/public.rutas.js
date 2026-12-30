const express = require('express');
const router = express.Router();
const { consultar } = require('../servicios/base_datos');
const { obtenerClaves, convertirJwkAMultibase } = require('../utilidades/llaves');
const { obtenerInsigniaPublica, verificarInsigniaPublica } = require('../controladores/controlador_insignias');
const { obtenerPerfilesAcademicosPublicos, obtenerPerfilAcademicoPublicoPorId } = require('../controladores/controlador_usuario');
const { obtenerMicrocredencialesPublicas, obtenerDetalleMicrocredencialPublica } = require('../controladores/controlador_microcredencial');
const { obtenerEmisionesPublicasPorMicrocredencial } = require('../controladores/controlador_insignias');

// Perfil del Emisor y Llave Pública
router.get('/issuer', async (req, res) => {
  try {
    const claves = await obtenerClaves();
    const host = claves.emisor_url || process.env.URL_BACKEND || 'http://localhost:3000';

    const idEmisor = `${host}/api/public/issuer`;
    const idClave = `${idEmisor}#key-1`;
    const clavePublicaMultibase = convertirJwkAMultibase(claves.clave_publica);

    const issuerProfile = {
      "@context": [
        "https://www.w3.org/2018/credentials/v1",
        "https://purl.imsglobal.org/spec/ob/v3p0/context.json",
        "https://www.w3.org/ns/cid/v1"
      ],
      "id": idEmisor,
      "type": ["Profile"],
      "name": "Escuela Superior Politécnica de Chimborazo (ESPOCH)",
      "url": "https://www.espoch.edu.ec",
      "email": process.env.CORREO_INSTITUCIONAL || "comunicacion@espoch.edu.ec",
      // El validador de 1EdTech busca la clave en la raíz del documento al resolver verificationMethod
      "controller": idEmisor,
      "publicKeyMultibase": clavePublicaMultibase,
      "verificationMethod": [
        {
          "id": idClave,
          "type": "Multikey",
          "controller": idEmisor,
          "publicKeyMultibase": clavePublicaMultibase
        }
      ],
      "assertionMethod": [idClave],
      "publicKey": [
        {
          "id": idClave,
          "type": "JsonWebKey2020",
          "controller": idEmisor,
          "publicKeyJwk": claves.clave_publica
        }
      ]
    };
    
    res.json(issuerProfile);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener perfil del emisor' });
  }
});

// Aserción (Insignia emitida)
router.get('/assertions/:idGlobal', async (req, res) => {
  try {
    const { idGlobal } = req.params;
    const query = 'SELECT assertion_jsonld, estado FROM insignia_emitida WHERE id_global = $1';
    const result = await consultar(query, [idGlobal]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Aserción no encontrada' });
    }

    const { assertion_jsonld, estado } = result.rows[0];

    // Si está revocada, en un entorno estricto podríamos retornar un 410 Gone,
    // o incluir el campo revoked: true. Para simplicidad, solo retornamos el json-ld, 
    // Open Badges 3.0 sugiere manejar revocación en el issuer profile o endpoint de status.
    if (estado === 2) {
      assertion_jsonld.revoked = true;
    }

    res.json(assertion_jsonld);
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener la aserción' });
  }
});

// Detalles públicos de la insignia (para la página de compartir)
router.get('/insignia/:idGlobal', obtenerInsigniaPublica);

// Verificación pública criptográfica y Open Badges 3.0
router.get('/verificar/:idGlobal', verificarInsigniaPublica);

// Obtener perfiles académicos públicos
router.get('/perfiles-academicos', obtenerPerfilesAcademicosPublicos);

// Obtener detalle de perfil académico público por id
router.get('/perfiles-academicos/:id', obtenerPerfilAcademicoPublicoPorId);

// Obtener microcredenciales públicas
router.get('/microcredenciales', obtenerMicrocredencialesPublicas);

// Obtener detalle público de una microcredencial por ID
router.get('/microcredenciales/:id', obtenerDetalleMicrocredencialPublica);

// Obtener emisiones públicas de una microcredencial
router.get('/microcredenciales/:idMicrocredencial/insignias', obtenerEmisionesPublicasPorMicrocredencial);

module.exports = router;

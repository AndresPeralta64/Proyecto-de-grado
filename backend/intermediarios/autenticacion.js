const jwt = require('jsonwebtoken');
const { consultar } = require('../servicios/base_datos');
require('dotenv').config();

/**
 * Intermediario para validar el token JWT en las peticiones.
 * Los roles y el estado de la cuenta se leen de la base de datos en cada petición, para que
 * los cambios hechos por un Administrador se apliquen de inmediato a las sesiones abiertas.
 */
const validarToken = async (req, res, next) => {
  // Obtener el token del encabezado Authorization (formato: Bearer TOKEN)
  const cabeceraAutorizacion = req.headers['authorization'];
  const token = cabeceraAutorizacion && cabeceraAutorizacion.split(' ')[1];

  if (!token) {
    return res.status(401).json({ 
      exito: false,
      mensaje: 'Acceso denegado. Inicie sesión para continuar.' 
    });
  }

  let datosToken;
  try {
    // Verificar la autenticidad del token usando la clave secreta
    datosToken = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(403).json({ 
      exito: false,
      mensaje: 'Token inválido o sesión expirada.' 
    });
  }

  try {
    const resultado = await consultar(
      `SELECT COALESCE(ARRAY_AGG(r.nombre::text ORDER BY r.nombre) FILTER (WHERE r.nombre IS NOT NULL), '{}') AS roles
       FROM usuario u
       LEFT JOIN usuario_rol ur ON u.id_usuario = ur.usuario
       LEFT JOIN rol r ON ur.rol = r.id_rol
       WHERE u.id_usuario = $1 AND u.activo = true
       GROUP BY u.id_usuario`,
      [datosToken.id]
    );

    if (resultado.rows.length === 0) {
      return res.status(401).json({
        exito: false,
        codigo: 'CUENTA_INACTIVA',
        mensaje: 'Su cuenta ya no está activa. Comuníquese con un administrador.'
      });
    }

    const rolesActuales = resultado.rows[0].roles;
    const rolesToken = [...(datosToken.roles || [datosToken.nombre_rol])].sort();
    const rolesCambiaron = rolesActuales.length !== rolesToken.length
      || [...rolesActuales].sort().some((rol, i) => rol !== rolesToken[i]);

    // Adjuntar los datos del usuario a la petición para uso posterior
    req.usuario = { ...datosToken, roles: rolesActuales, nombre_rol: rolesActuales[0] || null };

    if (rolesCambiaron) {
      // Entregar un token con los roles vigentes. Conserva la expiración (exp) del original.
      res.set('X-Token-Renovado', jwt.sign(req.usuario, process.env.JWT_SECRET));
    }
  } catch (error) {
    console.error('Error al validar la sesión:', error.message);
    return res.status(500).json({ exito: false, mensaje: 'No se pudo validar la sesión.' });
  }

  next();
};

module.exports = validarToken;

const createError = require('http-errors');
const express = require('express');
const path = require('path');
const fs = require('fs');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const helmet = require('helmet');
const cors = require('cors');
require('dotenv').config();

// Importar rutas
const autenticacionRutas = require('./rutas/autenticacion.rutas');
const usuariosRutas = require('./rutas/usuarios.rutas');
const microcredencialesRutas = require('./rutas/microcredenciales.rutas');
const insigniasRutas = require('./rutas/insignias.rutas');
const publicRutas = require('./rutas/public.rutas');
const estadisticasRutas = require('./rutas/estadisticas.rutas');

const app = express();

/**
 * Configuración de middleware base y seguridad
 */

// Redirección forzada a HTTPS en entornos de producción (HT-008 / RNF-004)
if (process.env.NODE_ENV === 'production') {
  app.enable('trust proxy');
  app.use((req, res, next) => {
    const esHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (!esHttps) {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
})); // Protege la aplicación permitiendo recursos cruzados para imágenes
app.use(cors({ exposedHeaders: ['X-Token-Renovado'] }));   // Habilita el intercambio de recursos de origen cruzado
app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Asegurar automáticamente la estructura de almacenamiento estático (recursos y sus subcarpetas)
const carpetasRecursos = [
  path.join(__dirname, 'recursos', 'perfiles'),
  path.join(__dirname, 'recursos', 'insignias'),
  path.join(__dirname, 'recursos', 'insignias_metadatos')
];
carpetasRecursos.forEach(carpeta => {
  if (!fs.existsSync(carpeta)) {
    fs.mkdirSync(carpeta, { recursive: true });
  }
});

app.use('/recursos', express.static(path.join(__dirname, 'recursos')));


/**
 * Definición de los puntos de entrada (endpoints) de la API
 */
app.use('/api/autenticacion', autenticacionRutas);
app.use('/api/usuarios', usuariosRutas);
app.use('/api/microcredenciales', microcredencialesRutas);
app.use('/api/insignias', insigniasRutas);
app.use('/api/public', publicRutas);
app.use('/api/estadisticas', estadisticasRutas);

/**
 * Manejo de errores
 */

// Capturar error 404 y enviarlo al manejador de errores global
app.use((req, res, next) => {
  next(createError(404, 'El recurso solicitado no existe en el servidor.'));
});

// Manejador de errores estandarizado para respuestas en formato JSON
app.use((err, req, res, next) => {
  const estado = err.status || 500;
  const mensaje = err.message || 'Ocurrió un error inesperado en el servidor.';
  
  // En desarrollo mostramos el stacktrace completo para depuración
  const esDesarrollo = req.app.get('env') === 'development';
  
  if (estado === 500) {
    console.error(`[Error 500]: ${err.stack}`);
  }

  res.status(estado).json({
    exito: false,
    mensaje,
    error: esDesarrollo ? err : {}
  });
});

module.exports = app;

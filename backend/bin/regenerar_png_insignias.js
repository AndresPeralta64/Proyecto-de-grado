const fs = require('fs');
const path = require('path');
const { consultar, pool } = require('../servicios/base_datos');
const { incrustarCredencialEnPng } = require('../utilidades/png_insignia');

/**
 * Reescribe los PNG de las insignias ya emitidas con el formato de incrustación de Open Badges 3.0.
 * No modifica la base de datos, la firma ni la URL de las insignias.
 *
 * Simulación:     node bin/regenerar_png_insignias.js
 * Aplicar cambios: node bin/regenerar_png_insignias.js --aplicar
 */
async function regenerarPngInsignias() {
  const aplicar = process.argv.includes('--aplicar');
  const directorio = path.join(__dirname, '..', 'recursos', 'insignias_metadatos');
  let correctas = 0;
  let fallidas = 0;

  try {
    const { rows } = await consultar(
      'SELECT id_global, png_baked_url, assertion_jsonld FROM insignia_emitida WHERE png_baked_url IS NOT NULL AND assertion_jsonld IS NOT NULL'
    );

    for (const insignia of rows) {
      try {
        const nombre = path.posix.basename(insignia.png_baked_url);
        const ruta = path.join(directorio, nombre);
        const credencial = typeof insignia.assertion_jsonld === 'string'
          ? JSON.parse(insignia.assertion_jsonld)
          : insignia.assertion_jsonld;

        const bufferNuevo = incrustarCredencialEnPng(fs.readFileSync(ruta), credencial);

        if (aplicar) {
          // Se escribe en un archivo temporal para no dejar un PNG a medias si el proceso se interrumpe
          const rutaTemporal = `${ruta}.tmp`;
          fs.writeFileSync(rutaTemporal, bufferNuevo);
          fs.renameSync(rutaTemporal, ruta);
        }
        correctas++;
      } catch (error) {
        fallidas++;
        console.error(`No se pudo regenerar la insignia ${insignia.id_global}: ${error.message}`);
      }
    }

    console.log(`${aplicar ? 'Regeneradas' : 'Se regenerarían'}: ${correctas}. Con error: ${fallidas}.`);
    if (!aplicar) console.log('Simulación: no se modificó ningún archivo. Use --aplicar para guardar los cambios.');
  } catch (error) {
    console.error('Error al regenerar las insignias:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

regenerarPngInsignias();

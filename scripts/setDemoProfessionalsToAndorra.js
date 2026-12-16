'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');

const andorraLaVella = { lat: 42.5063, lng: 1.5218 };
const applyChanges = process.argv.includes('--apply');

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI no está configurado');
  }

  await mongoose.connect(process.env.MONGO_URI);

  try {
    const filter = { role: 'profesional' };
    const total = await User.countDocuments(filter);
    const pendientes = await User.countDocuments({
      ...filter,
      $or: [
        { locationMode: { $ne: 'fixed' } },
        { 'ubicacion.lat': { $ne: andorraLaVella.lat } },
        { 'ubicacion.lng': { $ne: andorraLaVella.lng } },
      ],
    });

    if (!applyChanges) {
      console.log(
        `Vista previa: ${pendientes} de ${total} profesionales se actualizarían ` +
          'a Andorra la Vella. Ejecuta con --apply para guardar los cambios.',
      );
      return;
    }

    const result = await User.updateMany(filter, {
      $set: {
        ubicacion: andorraLaVella,
        locationMode: 'fixed',
      },
    });
    const verified = await User.countDocuments({
      ...filter,
      locationMode: 'fixed',
      'ubicacion.lat': andorraLaVella.lat,
      'ubicacion.lng': andorraLaVella.lng,
    });

    console.log(
      `Actualizados ${result.modifiedCount} de ${result.matchedCount} profesionales ` +
        `a Andorra la Vella (ubicación fija). Verificación: ${verified}/${total}.`,
    );

    if (verified !== total) {
      throw new Error('No se pudo verificar la ubicación de todos los profesionales');
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('Error al actualizar ubicaciones:', error.message);
  process.exitCode = 1;
});

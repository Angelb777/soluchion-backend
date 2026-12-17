const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Order = require('../models/order');
const {
  findClosestLocation,
  isValidLocation,
  MAX_PROFESSIONAL_DISTANCE_KM
} = require('../utils/professionalLocations');

// GET /api/public/profesionales?lat=...&lng=...
router.get('/profesionales', async (req, res) => {
  try {
    const latC = Number(req.query.lat);
    const lngC = Number(req.query.lng);
    const origen = { lat: latC, lng: lngC };

    console.log('🔎 [/public/profesionales] query:', req.query);

    if (!isValidLocation(origen)) {
      console.log('⛔ Coordenadas inválidas');
      return res.status(400).json({ error: 'Faltan o son inválidas las coordenadas del cliente' });
    }

    const profesionales = await User.find({
      role: 'profesional',
      isVerified: true,
      $or: [
        { 'ubicacion.lat': { $exists: true, $ne: null } },
        { 'ubicacionesFijas.0': { $exists: true } }
      ]
    })
      .select('nombre email categorias ubicacion locationMode ubicacionesFijas hourlyRate basePrices portfolioImages isVerified')
      .lean();

    console.log(`📦 Candidatos (verificados con ubicación): ${profesionales.length}`);

    const resultados = await Promise.all(
      profesionales.map(async (pro) => {
        const cercana = findClosestLocation(pro, origen);
        if (!cercana) return null;

        if (cercana.distanceKm > MAX_PROFESSIONAL_DISTANCE_KM) {
          console.log(`📏 ${pro.nombre} fuera de 10km: ${cercana.distanceKm.toFixed(2)}km`);
          return null;
        }

        const valoraciones = await Order.find({
          profesionalId: pro._id,
          valoracion: { $exists: true }
        }).select('valoracion');

        let media = 0;
        let total = 0;
        if (valoraciones.length > 0) {
          const sum = valoraciones.reduce((acc, v) => acc + (v.valoracion || 0), 0);
          media = Number((sum / valoraciones.length).toFixed(1));
          total = valoraciones.length;
        }

        return {
          _id: pro._id,
          nombre: pro.nombre,
          email: pro.email,
          categorias: pro.categorias,
          ubicacion: {
            lat: cercana.location.lat,
            lng: cercana.location.lng
          },
          hourlyRate: pro.hourlyRate,
          basePrices: pro.basePrices,
          portfolioImages: pro.portfolioImages || [],
          isVerified: pro.isVerified,
          mediaValoracion: media,
          totalValoraciones: total,
          distancia: cercana.distanceKm.toFixed(1)
        };
      })
    );

    const filtrados = resultados.filter(Boolean);
    console.log(`✅ Devueltos al cliente: ${filtrados.length}`);
    res.json(filtrados);
  } catch (error) {
    console.error('❌ Error en /public/profesionales:', error);
    res.status(500).json({ error: 'Error al obtener profesionales' });
  }
});

module.exports = router;

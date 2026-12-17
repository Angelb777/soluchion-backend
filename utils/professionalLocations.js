'use strict';

const MAX_PROFESSIONAL_DISTANCE_KM = 10;

function isValidLocation(location) {
  if (!location || location.lat === null || location.lat === undefined ||
      location.lng === null || location.lng === undefined) {
    return false;
  }

  const lat = Number(location.lat);
  const lng = Number(location.lng);

  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180;
}

function normalizeFixedLocations(locations) {
  if (!Array.isArray(locations)) return null;

  const normalized = [];

  for (const location of locations) {
    if (!location || typeof location.nombre !== 'string' ||
        location.nombre.trim().length === 0 ||
        location.lat === null || location.lat === undefined ||
        location.lng === null || location.lng === undefined ||
        String(location.lat).trim().length === 0 ||
        String(location.lng).trim().length === 0) {
      return null;
    }

    const lat = Number(location.lat);
    const lng = Number(location.lng);
    if (!isValidLocation({ lat, lng })) return null;

    normalized.push({
      nombre: location.nombre.trim(),
      lat,
      lng
    });
  }

  return normalized;
}

function getActiveLocations(profesional) {
  if (profesional.locationMode === 'fixed') {
    const fixedLocations = Array.isArray(profesional.ubicacionesFijas)
      ? profesional.ubicacionesFijas.filter(isValidLocation)
      : [];

    if (fixedLocations.length > 0) return fixedLocations;
  }

  return isValidLocation(profesional.ubicacion)
    ? [profesional.ubicacion]
    : [];
}

function distanceBetweenKm(first, second) {
  if (!isValidLocation(first) || !isValidLocation(second)) return Infinity;

  const toRadians = (degrees) => degrees * Math.PI / 180;
  const lat1 = Number(first.lat);
  const lng1 = Number(first.lng);
  const lat2 = Number(second.lat);
  const lng2 = Number(second.lng);
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
    Math.sin(dLng / 2) ** 2;
  const clampedA = Math.min(1, Math.max(0, a));

  return 6371 * 2 * Math.atan2(
    Math.sqrt(clampedA),
    Math.sqrt(1 - clampedA)
  );
}

function findClosestLocation(profesional, origin) {
  if (!isValidLocation(origin)) return null;

  let closest = null;
  for (const location of getActiveLocations(profesional)) {
    const distanceKm = distanceBetweenKm(location, origin);
    if (closest === null || distanceKm < closest.distanceKm) {
      closest = { location, distanceKm };
    }
  }

  return closest;
}

module.exports = {
  MAX_PROFESSIONAL_DISTANCE_KM,
  distanceBetweenKm,
  findClosestLocation,
  getActiveLocations,
  isValidLocation,
  normalizeFixedLocations
};

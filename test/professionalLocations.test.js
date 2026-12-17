'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  findClosestLocation,
  getActiveLocations,
  normalizeFixedLocations
} = require('../utils/professionalLocations');

test('fixed mode uses the nearest of multiple saved locations', () => {
  const professional = {
    locationMode: 'fixed',
    ubicacion: { lat: 0, lng: 0 },
    ubicacionesFijas: [
      { nombre: 'Local norte', lat: 42.5, lng: 1.5 },
      { nombre: 'Local sur', lat: 41.4, lng: 2.2 }
    ]
  };

  const closest = findClosestLocation(professional, { lat: 42.51, lng: 1.51 });

  assert.equal(closest.location.nombre, 'Local norte');
  assert.ok(closest.distanceKm < 2);
});

test('dynamic mode ignores saved business locations', () => {
  const professional = {
    locationMode: 'dynamic',
    ubicacion: { lat: 42.5, lng: 1.5 },
    ubicacionesFijas: [{ nombre: 'Local', lat: 0, lng: 0 }]
  };

  assert.deepEqual(getActiveLocations(professional), [professional.ubicacion]);
});

test('fixed mode falls back to the legacy location when no locations are saved', () => {
  const legacyLocation = { lat: 42.5, lng: 1.5 };
  const professional = {
    locationMode: 'fixed',
    ubicacion: legacyLocation,
    ubicacionesFijas: []
  };

  assert.deepEqual(getActiveLocations(professional), [legacyLocation]);
});

test('fixed locations reject invalid coordinates and empty names', () => {
  assert.equal(
    normalizeFixedLocations([{ nombre: 'Local', lat: 92, lng: 1 }]),
    null
  );
  assert.equal(
    normalizeFixedLocations([{ nombre: '  ', lat: 42, lng: 1 }]),
    null
  );
  assert.deepEqual(normalizeFixedLocations([]), []);
});

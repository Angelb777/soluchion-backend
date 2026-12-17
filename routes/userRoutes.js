const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Order = require('../models/order'); // ✅ IMPORTADO para calcular valoraciones
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const verifyToken = require('../middleware/verifyToken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const {
  findClosestLocation,
  isValidLocation,
  normalizeFixedLocations,
  MAX_PROFESSIONAL_DISTANCE_KM
} = require('../utils/professionalLocations');

const profileDir = path.join(__dirname, '..', 'uploads', 'profiles');
if (!fs.existsSync(profileDir)) {
  fs.mkdirSync(profileDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/profiles/');
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    cb(null, `${req.params.id}-${Date.now()}${ext}`);
  }
});

const upload = multer({ storage });


// REGISTRO
router.post('/register', async (req, res) => {
  const {
    nombre,
    email,
    role,
    ubicacion,
    password,
    categorias,
    hourlyRate,
    basePrices,
    nickname, // ✅ NUEVO
    locationMode,
    ubicacionesFijas
  } = req.body;

  try {
    const modoUbicacion = locationMode || 'dynamic';
    const locales = normalizeFixedLocations(ubicacionesFijas || []);

    if (!['fixed', 'dynamic'].includes(modoUbicacion) || locales === null) {
      return res.status(400).json({ error: 'Configuración de ubicación inválida' });
    }

    if (modoUbicacion === 'fixed' && locales.length === 0) {
      return res.status(400).json({ error: 'Añade al menos un local para usar ubicación fija' });
    }

    // ❌ EMAIL DUPLICADO
    const existenteEmail = await User.findOne({ email });
    if (existenteEmail) {
      return res.status(400).json({ error: '❌ Ya existe un usuario con ese correo' });
    }

    // ❌ NICKNAME DUPLICADO
    const existenteNick = await User.findOne({ nickname: nickname.toLowerCase() });
    if (existenteNick) {
      return res.status(400).json({ error: '❌ Este nickname ya está en uso' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const nuevo = new User({
  nombre,
  email,
  nickname: nickname.toLowerCase(), // 👈 AQUÍ EXACTAMENTE
  role,
  ubicacion: modoUbicacion === 'fixed' ? locales[0] : ubicacion,
  locationMode: modoUbicacion,
  ubicacionesFijas: locales,
  categorias,
  hourlyRate,
  basePrices,
  password: hashedPassword,
  portfolioImages: []
   });

    await nuevo.save();

    const token = jwt.sign(
      { id: nuevo._id, role: nuevo.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({ message: '✅ Usuario registrado', user: nuevo, token });

  } catch (error) {
    console.error('❌ Error al registrar usuario:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// 🔍 Buscar usuario por nickname
router.get('/nickname/:nickname', async (req, res) => {
  try {
    const user = await User.findOne({ 
    nickname: req.params.nickname.toLowerCase() 
    }).select('_id nombre nickname');

    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json(user);

  } catch (error) {
    console.error('❌ Error buscando nickname:', error);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

router.post('/:id/foto', verifyToken, upload.single('foto'), async (req, res) => {
  console.log('🧪 Entró a ruta /users/:id/foto');
  console.log('🧪 req.file:', req.file);
  console.log('🧪 Headers:', req.headers);
  console.log('🧪 req.file:', req.file);
  console.log('🧪 req.body:', req.body);

  try {
    if (!req.file) return res.status(400).json({ error: 'Archivo no recibido' });

    if (req.user.id !== req.params.id) {
      return res.status(403).json({ error: 'No autorizado para modificar este perfil' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).send('Usuario no encontrado');

    user.fotoPerfil = `/uploads/profiles/${req.file.filename}`;
    await user.save();

    res.json({ url: user.fotoPerfil });
  } catch (error) {
    console.error('❌ Error en upload:', error);
    res.status(500).send('Error al subir la foto');
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: '❌ Usuario no encontrado' });

    if (!user.password) return res.status(401).json({ error: '❌ Usuario mal creado (sin contraseña)' });

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) return res.status(401).json({ error: '❌ Contraseña incorrecta' });

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ token, user });
  } catch (error) {
    console.error('❌ Error en login:', error);
    res.status(500).json({ error: 'Error en el servidor' });
  }
});

// GET /me
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(user);
  } catch (error) {
    console.error("❌ Error al obtener /me:", error);
    res.status(500).json({ error: 'Error interno' });
  }
});

// LISTAR TODOS LOS USUARIOS
router.get('/', async (req, res) => {
  const adminToken = req.headers.authorization;

  if (adminToken !== 'Bearer MI_CLAVE_SECRETA_ADMIN') {
    return res.status(401).json({ error: 'No autorizado' });
  }

  try {
    const usuarios = await User.find().select('-password');
    res.json(usuarios);
  } catch (error) {
    console.error("❌ Error al listar usuarios:", error);
    res.status(500).json({ error: 'Error al obtener usuarios' });
  }
});

// OBTENER PROFESIONALES (con media valoraciones y portfolio)
// OBTENER PROFESIONALES (con media valoraciones y portfolio)
router.get('/profesionales', async (req, res) => {
  try {
    const { lat: latCliente, lng: lngCliente } = req.query;
    const origen = { lat: Number(latCliente), lng: Number(lngCliente) };

    if (latCliente === undefined || lngCliente === undefined || !isValidLocation(origen)) {
      return res.status(400).json({ error: 'Faltan coordenadas del cliente' });
    }

    // ✅ Solo profesionales verificados y con ubicación registrada
    const profesionales = await User.find({
      role: 'profesional',
      isVerified: true,
      $or: [
        { 'ubicacion.lat': { $exists: true, $ne: null } },
        { 'ubicacionesFijas.0': { $exists: true } }
      ]
    }).select('-password');

    const resultados = await Promise.all(
      profesionales.map(async (pro) => {
        const cercana = findClosestLocation(pro, origen);

        if (!cercana || cercana.distanceKm > MAX_PROFESSIONAL_DISTANCE_KM) return null;

        const valoraciones = await Order.find({
          profesionalId: pro._id,
          valoracion: { $exists: true }
        }).select('valoracion');

        let media = 0;
        let total = 0;

        if (valoraciones.length > 0) {
          const sum = valoraciones.reduce((acc, v) => acc + (v.valoracion || 0), 0);
          media = parseFloat((sum / valoraciones.length).toFixed(1));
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

    res.json(resultados.filter(p => p !== null));
  } catch (error) {
    console.error("❌ Error al obtener profesionales:", error);
    res.status(500).json({ error: 'Error al obtener profesionales' });
  }
});


// Obtener todos los usuarios para el dashboard
router.get('/usuarios/lista', async (req, res) => {
  if (!req.session?.isAdmin) return res.status(401).json({ error: 'No autorizado' });

  try {
    const usuarios = await User.find().select('-password');
    res.json(usuarios);
  } catch (err) {
    console.error('❌ Error al obtener usuarios:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Eliminar usuario por ID
router.delete('/usuarios/:id', async (req, res) => {
  if (!req.session?.isAdmin) return res.status(401).json({ error: 'No autorizado' });

  try {
    const result = await User.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Usuario no encontrado' });

    res.json({ message: '✅ Usuario eliminado' });
  } catch (err) {
    console.error('❌ Error al eliminar usuario:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Actualizar datos del profesional
router.put('/:id', verifyToken, async (req, res) => {
  try {
    const userId = req.params.id;

    // Solo puede actualizarse a sí mismo
    if (req.user.id !== userId) {
      return res.status(403).json({ error: 'No autorizado' });
    }

    const existing = await User.findById(userId)
      .select('role locationMode ubicacionesFijas');
    if (!existing) return res.status(404).json({ error: 'Usuario no encontrado' });

    const updates = {};
    for (const field of ['nombre', 'hourlyRate', 'basePrices', 'portfolioImages']) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = req.body[field];
      }
    }

    const hasLocationMode = Object.prototype.hasOwnProperty.call(req.body, 'locationMode');
    const hasFixedLocations = Object.prototype.hasOwnProperty.call(req.body, 'ubicacionesFijas');
    if (hasLocationMode || hasFixedLocations) {
      if (existing.role !== 'profesional') {
        return res.status(403).json({ error: 'Solo los profesionales pueden cambiar su ubicación' });
      }

      const locationMode = hasLocationMode
        ? req.body.locationMode
        : existing.locationMode || 'dynamic';
      if (!['fixed', 'dynamic'].includes(locationMode)) {
        return res.status(400).json({ error: 'Modo de ubicación inválido' });
      }

      const fixedLocations = hasFixedLocations
        ? normalizeFixedLocations(req.body.ubicacionesFijas)
        : normalizeFixedLocations(existing.ubicacionesFijas || []);

      if (fixedLocations === null) {
        return res.status(400).json({ error: 'La lista de locales no es válida' });
      }
      if (locationMode === 'fixed' && fixedLocations.length === 0) {
        return res.status(400).json({ error: 'Añade al menos un local para usar ubicación fija' });
      }

      updates.locationMode = locationMode;
      if (hasFixedLocations) updates.ubicacionesFijas = fixedLocations;
    }

    const actualizado = await User.findByIdAndUpdate(
      userId,
      updates,
      { new: true }
    ).select('-password');

    if (!actualizado) return res.status(404).json({ error: 'Usuario no encontrado' });

    res.json(actualizado);
  } catch (error) {
    console.error('❌ Error al actualizar usuario:', error);
    res.status(500).json({ error: 'Error al actualizar los datos' });
  }
});

// ⬇️ Añade esto antes del export
router.get('/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password -ubicacionesFijas');
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(user);
  } catch (error) {
    console.error('❌ Error al obtener usuario por ID:', error);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// ✅ Actualizar ubicación del usuario (cliente o profesional)
// ✅ Actualizar ubicación del usuario (cliente o profesional)
router.put('/:id/ubicacion', verifyToken, async (req, res) => {
  try {
    // Fuerza a número por si llegan como string
    const latN = Number(req.body.lat);
    const lngN = Number(req.body.lng);

    if (!isValidLocation({ lat: latN, lng: lngN })) {
      return res.status(400).json({ error: 'Coordenadas inválidas' });
    }

    if (req.user.id !== req.params.id) {
      return res.status(403).json({ error: 'No autorizado' });
    }

    const usuarioExistente = await User.findById(req.params.id).select('role locationMode');
    if (!usuarioExistente) return res.status(404).json({ error: 'Usuario no encontrado' });

    if (
      usuarioExistente.role === 'profesional' &&
      usuarioExistente.locationMode === 'fixed'
    ) {
      return res.status(409).json({ error: 'La ubicación de este profesional es fija' });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { ubicacion: { lat: latN, lng: lngN } },
      { new: true }
    ).select('-password');

    res.json({ success: true, user });
  } catch (err) {
    console.error('❌ Error al actualizar ubicación:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ✅ Admin: actualizar nickname de un usuario
router.put('/usuarios/:id/nickname', async (req, res) => {
  if (!req.session?.isAdmin) {
    return res.status(401).json({ error: 'No autorizado' });
  }

  try {
    const { nickname } = req.body;

    if (!nickname || !nickname.trim()) {
      return res.status(400).json({ error: 'El nickname es obligatorio' });
    }

    const nicknameLimpio = nickname.trim().toLowerCase();

    // comprobar si ya lo usa otro usuario
    const existe = await User.findOne({
      nickname: nicknameLimpio,
      _id: { $ne: req.params.id }
    });

    if (existe) {
      return res.status(400).json({ error: 'Ese nickname ya está en uso' });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { nickname: nicknameLimpio },
      { new: true, runValidators: false }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json({
      message: '✅ Nickname actualizado correctamente',
      user
    });
  } catch (error) {
    console.error('❌ Error al actualizar nickname:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;

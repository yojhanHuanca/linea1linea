import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Configuración de multer para subida de archivos
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.xlsx', '.xls', '.csv'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos .xlsx, .xls y .csv'));
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

// Utilidades para automatización de campos
function calculateDerivedFields(fecha: string, horaEvento: string) {
  const [day, month, year] = fecha.split('/').map(Number);
  const date = new Date(year, month - 1, day);
  
  const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  
  const anio = year;
  const mes = months[month - 1];
  const mes_1 = month;
  
  // Calcular semana del año
  const startOfYear = new Date(year, 0, 1);
  const diff = date.getTime() - startOfYear.getTime();
  const oneWeek = 7 * 24 * 60 * 60 * 1000;
  const sem = Math.floor(diff / oneWeek) + 1;
  
  const dia = days[date.getDay()];
  
  // Calcular rango horario
  const [hour, minute] = horaEvento.split(':').map(Number);
  const hourStart = Math.floor(hour / 1) * 1;
  const rangoHorario = `${hourStart.toString().padStart(2, '0')}:00 - ${(hourStart + 1).toString().padStart(2, '0')}:59`;
  
  return { anio, mes, mes_1, sem, dia, rangoHorario };
}

// Función para generar código de evento
function generateEventCode(year: number): string {
  const randomNum = Math.floor(Math.random() * 90000) + 10000;
  return `EV-${year}-${randomNum}`;
}

// Función para mapear columnas de Excel
function mapExcelColumns(headers: string[]) {
  const fieldMapping: Record<string, string> = {};
  const availableFields = [
    'fecha', 'horaEvento', 'tipoIncidente', 'descripcion', 'ubicacion', 
    'tipoVia', 'direccionVia', 'lugarIncidente', 'modeloMR', 'nroMR', 
    'nroCarrera', 'personalInvolucrado', 'tipoCausa', 'posibleCausa', 
    'informacionAdicional', 'camaraMonitoreada', 'camaraSeleccionada', 'demora'
  ];
  
  const normalizedHeaders = headers.map(h => h.toLowerCase().trim());
  
  availableFields.forEach(field => {
    const possibleNames = getFieldAliases(field);
    const matchedIndex = normalizedHeaders.findIndex(h => 
      possibleNames.some(alias => h.includes(alias))
    );
    if (matchedIndex !== -1) {
      fieldMapping[field] = headers[matchedIndex];
    }
  });
  
  return fieldMapping;
}

function getFieldAliases(field: string): string[] {
  const aliases: Record<string, string[]> = {
    fecha: ['fecha', 'date'],
    horaEvento: ['hora', 'time', 'hora evento'],
    tipoIncidente: ['tipo incidente', 'incidente', 'tipo'],
    descripcion: ['descripción', 'description', 'descripcion'],
    ubicacion: ['ubicación', 'location', 'ubicacion'],
    tipoVia: ['tipo vía', 'via', 'tipo via'],
    direccionVia: ['dirección vía', 'direccion', 'direccion via'],
    lugarIncidente: ['lugar', 'lugar incidente'],
    modeloMR: ['modelo mr', 'modelo'],
    nroMR: ['nro mr', 'numero mr', 'mr'],
    nroCarrera: ['nro carrera', 'carrera'],
    personalInvolucrado: ['personal', 'personal involucrado'],
    tipoCausa: ['tipo causa', 'causa'],
    posibleCausa: ['posible causa', 'causa posible'],
    informacionAdicional: ['información adicional', 'adicional', 'informacion adicional'],
    camaraMonitoreada: ['cámara', 'camara', 'camara monitoreada'],
    camaraSeleccionada: ['camara seleccionada'],
    demora: ['demora', 'delay']
  };
  
  return aliases[field] || [field];
}

// ENDPOINTS

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Monitoreo API is running' });
});

// Obtener todos los eventos
app.get('/api/events', async (req, res) => {
  try {
    const { status, tipoIncidente, fuente, limit = 50, offset = 0 } = req.query;
    
    const where: any = {};
    if (status) where.status = status;
    if (tipoIncidente) where.tipoIncidente = tipoIncidente;
    if (fuente) where.fuente = fuente;
    
    const events = await prisma.operativeEvent.findMany({
      where,
      take: Number(limit),
      skip: Number(offset),
      orderBy: { createdAt: 'desc' }
    });
    
    const total = await prisma.operativeEvent.count({ where });
    
    res.json({ events, total, limit: Number(limit), offset: Number(offset) });
  } catch (error) {
    console.error('Error fetching events:', error);
    res.status(500).json({ error: 'Error al obtener eventos' });
  }
});

// Obtener un evento por ID
app.get('/api/events/:id', async (req, res) => {
  try {
    const event = await prisma.operativeEvent.findUnique({
      where: { id: req.params.id },
      include: { history: true }
    });
    
    if (!event) {
      return res.status(404).json({ error: 'Evento no encontrado' });
    }
    
    res.json(event);
  } catch (error) {
    console.error('Error fetching event:', error);
    res.status(500).json({ error: 'Error al obtener evento' });
  }
});

// Crear evento manualmente
app.post('/api/events', async (req, res) => {
  try {
    const data = req.body;
    
    // Calcular campos derivados
    const derived = calculateDerivedFields(data.fecha, data.horaEvento);
    
    const event = await prisma.operativeEvent.create({
      data: {
        ...data,
        ...derived,
        code: generateEventCode(derived.anio),
        fuente: 'MANUAL',
        createdBy: data.createdBy || 'Usuario'
      }
    });
    
    // Crear historial
    await prisma.eventHistory.create({
      data: {
        eventId: event.id,
        usuario: data.createdBy || 'Usuario',
        accion: 'Evento registrado',
        descripcion: 'Registro manual del evento'
      }
    });
    
    res.status(201).json(event);
  } catch (error) {
    console.error('Error creating event:', error);
    res.status(500).json({ error: 'Error al crear evento' });
  }
});

// Actualizar evento
app.put('/api/events/:id', async (req, res) => {
  try {
    const data = req.body;
    
    // Recalcular campos derivados si cambió fecha u hora
    const derived = calculateDerivedFields(data.fecha, data.horaEvento);
    
    const event = await prisma.operativeEvent.update({
      where: { id: req.params.id },
      data: {
        ...data,
        ...derived,
        updatedBy: data.updatedBy || 'Usuario'
      }
    });
    
    // Crear historial
    await prisma.eventHistory.create({
      data: {
        eventId: event.id,
        usuario: data.updatedBy || 'Usuario',
        accion: 'Evento actualizado',
        descripcion: 'Actualización del evento'
      }
    });
    
    res.json(event);
  } catch (error) {
    console.error('Error updating event:', error);
    res.status(500).json({ error: 'Error al actualizar evento' });
  }
});

// Eliminar evento
app.delete('/api/events/:id', async (req, res) => {
  try {
    await prisma.operativeEvent.delete({
      where: { id: req.params.id }
    });
    
    res.json({ message: 'Evento eliminado' });
  } catch (error) {
    console.error('Error deleting event:', error);
    res.status(500).json({ error: 'Error al eliminar evento' });
  }
});

// Obtener estadísticas
app.get('/api/stats', async (req, res) => {
  try {
    const total = await prisma.operativeEvent.count();
    const today = new Date().toISOString().slice(0, 10);
    const todayEvents = await prisma.operativeEvent.count({
      where: { createdAt: { gte: new Date(today) } }
    });
    const pending = await prisma.operativeEvent.count({
      where: { status: { in: ['registrado', 'en_revision'] } }
    });
    const imported = await prisma.operativeEvent.count({
      where: { fuente: { in: ['EXCEL', 'URL'] } }
    });
    const manual = await prisma.operativeEvent.count({
      where: { fuente: 'MANUAL' }
    });
    
    res.json({ total, today: todayEvents, pending, imported, manual });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Error al obtener estadísticas' });
  }
});

// Subir archivo para importación
app.post('/api/import/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No se proporcionó ningún archivo' });
    }
    
    const filePath = req.file.path;
    const ext = path.extname(req.file.originalname).toLowerCase();
    
    let data: any[] = [];
    
    if (ext === '.csv') {
      // Procesar CSV
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      const parsed = Papa.parse(fileContent, { header: true });
      data = parsed.data as any[];
    } else {
      // Procesar Excel
      const workbook = XLSX.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      data = XLSX.utils.sheet_to_json(worksheet);
    }
    
    // Detectar columnas
    const headers = Object.keys(data[0] || {});
    const fieldMapping = mapExcelColumns(headers);
    
    // Limpiar archivo temporal
    fs.unlinkSync(filePath);
    
    res.json({
      success: true,
      fileName: req.file.originalname,
      totalRecords: data.length,
      headers,
      fieldMapping,
      preview: data.slice(0, 5)
    });
  } catch (error) {
    console.error('Error uploading file:', error);
    res.status(500).json({ error: 'Error al procesar archivo' });
  }
});

// Importar desde URL
app.post('/api/import/url', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({ error: 'URL no proporcionada' });
    }
    
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('No se pudo acceder a la URL');
      }
      
      const buffer = await response.arrayBuffer();
      const ext = url.split('.').pop()?.toLowerCase();
      
      let data: any[] = [];
      
      if (ext === 'csv') {
        const text = new TextDecoder().decode(buffer);
        const parsed = Papa.parse(text, { header: true });
        data = parsed.data as any[];
      } else {
        const workbook = XLSX.read(buffer);
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        data = XLSX.utils.sheet_to_json(worksheet);
      }
      
      const headers = Object.keys(data[0] || {});
      const fieldMapping = mapExcelColumns(headers);
      
      res.json({
        success: true,
        url,
        totalRecords: data.length,
        headers,
        fieldMapping,
        preview: data.slice(0, 5)
      });
    } catch (fetchError) {
      res.status(400).json({ 
        error: 'No se pudo acceder a la URL. Puede requerir autenticación o no ser accesible públicamente.' 
      });
    }
  } catch (error) {
    console.error('Error importing from URL:', error);
    res.status(500).json({ error: 'Error al importar desde URL' });
  }
});

// Confirmar importación
app.post('/api/import/confirm', async (req, res) => {
  try {
    const { data, fieldMapping, fuente, archivoOriginal, urlOriginal, createdBy } = req.body;
    
    const results = {
      total: data.length,
      imported: 0,
      errors: 0,
      errorDetails: [] as any[]
    };
    
    for (let i = 0; i < data.length; i++) {
      try {
        const row = data[i];
        const mappedData: any = {};
        
        // Mapear campos
        Object.entries(fieldMapping).forEach(([field, excelColumn]) => {
          mappedData[field] = row[excelColumn];
        });
        
        // Validar campos requeridos
        if (!mappedData.fecha || !mappedData.horaEvento) {
          results.errors++;
          results.errorDetails.push({
            row: i + 1,
            error: 'Faltan campos requeridos (fecha o horaEvento)'
          });
          continue;
        }
        
        // Calcular campos derivados
        const derived = calculateDerivedFields(mappedData.fecha, mappedData.horaEvento);
        
        // Crear evento
        await prisma.operativeEvent.create({
          data: {
            ...mappedData,
            ...derived,
            code: generateEventCode(derived.anio),
            fuente: fuente || 'EXCEL',
            archivoOriginal,
            urlOriginal,
            fechaImportacion: new Date(),
            createdBy: createdBy || 'Usuario'
          }
        });
        
        results.imported++;
      } catch (error) {
        results.errors++;
        results.errorDetails.push({
          row: i + 1,
          error: error instanceof Error ? error.message : 'Error desconocido'
        });
      }
    }
    
    res.json(results);
  } catch (error) {
    console.error('Error confirming import:', error);
    res.status(500).json({ error: 'Error al confirmar importación' });
  }
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log(`Monitoreo API server running on port ${PORT}`);
});

// Manejo de errores
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

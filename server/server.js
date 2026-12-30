const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const dotenv = require('dotenv');
const path = require('path');
const connectDB = require('./config/db');
const Product = require('./models/Product');
const {
  securityHeaders,
  sanitizeInput,
  authLimiter,
  apiLimiter
} = require('./middleware/security');

// Load environment variables
dotenv.config();

// Connect to Database
connectDB().then(async () => {
  try {
    const mongoose = require('mongoose');
    // Drop the unique code index if it exists, to allow duplicate codes
    await mongoose.connection.collections['products'].dropIndex('code_1');
    console.log('Successfully dropped unique code index from products collection.');
  } catch (err) {
    // Index might not exist, which is fine
  }
  try {
    await Product.collection.createIndex({ code: 1 }, { name: 'product_code_lookup' });
  } catch (err) {
    console.error(`Could not create product code lookup index: ${err.message}`);
  }
  const reconcileStocks = require('./utils/stockReconciler');
  reconcileStocks();
});

const app = express();

// Trust reverse proxy (Render/Vercel/Nginx) for accurate client IP & rate limiting
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers
app.use(securityHeaders);

// CORS configuration (restrict to CORS_ORIGIN / CLIENT_URL when configured)
const allowedOrigins = (process.env.CORS_ORIGIN || process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(Object.assign(new Error('Not allowed by CORS'), { status: 403 }));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// Body parsing with size limits & NoSQL injection sanitization
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(sanitizeInput);

// Rate limiting
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/refresh', authLimiter);
app.use('/api', apiLimiter);

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// Map Routers
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/brands', require('./routes/brandRoutes'));
app.use('/api/customers', require('./routes/customerRoutes'));
app.use('/api/suppliers', require('./routes/supplierRoutes'));
app.use('/api/warehouses', require('./routes/warehouseRoutes'));
app.use('/api/pos', require('./routes/posRoutes'));
app.use('/api/purchases', require('./routes/purchaseRoutes'));
app.use('/api/sales', require('./routes/salesRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/auditlogs', require('./routes/auditLogRoutes'));
app.use('/api/adjustments', require('./routes/adjustmentRoutes'));

// Catch-all for undefined API routes to return JSON instead of HTML 404
app.all('/api/*', (req, res) => {
  console.warn(`[API 404] Route not found: ${req.method} ${req.originalUrl}`);
  res.status(404).json({ 
    success: false, 
    message: `Backend API route not found: ${req.method} ${req.originalUrl}` 
  });
});

// Serve Static Frontend Assets (Production configuration)
const clientBuildPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientBuildPath));

// Fallback to React Router Index
app.get('*', (req, res) => {
  const indexFile = path.join(clientBuildPath, 'index.html');
  res.sendFile(indexFile, (err) => {
    if (err) {
      // In development or if build is missing, return a simple JSON response
      res.status(200).json({
        message: 'Deepali Shop API is running. Client build was not found (run client in dev mode).',
        status: 'online'
      });
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', err.message);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'production'} mode on port ${PORT}`);
});

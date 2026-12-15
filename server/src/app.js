// Builds the Express app: middleware, routes, and the error handler.
// (server.js starts it; the tests import it without starting the real port.)
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { CSP_DIRECTIVES } from './security.js';
import multer from 'multer';
import { config } from './config.js';
import { AppError } from './errors.js';
import { authRouter } from './routes/auth.js';
import { categoriesRouter, productsRouter } from './routes/products.js';
import { batchesRouter, alertsRouter, dashboardRouter } from './routes/stock.js';
import { suppliersRouter, purchaseOrdersRouter } from './routes/suppliers.js';
import { salesRouter } from './routes/sales.js';
import { ordersRouter } from './routes/orders.js';
import { usersRouter, reportsRouter } from './routes/admin.js';
import { pharmacyRouter } from './routes/pharmacy.js';
import { ownerRouter, meRouter } from './routes/owner.js';
import { ownerAnalyticsRouter } from './routes/ownerAnalytics.js';
import { ownerReportsRouter } from './routes/ownerReports.js';
import { ownerMeetingsRouter, myMeetingsRouter } from './routes/meetings.js';
import { orderReviewRouter, publicReviewsRouter, ownerReviewsRouter } from './routes/reviews.js';
import { waitingListRouter } from './routes/waitingList.js';
import { recurringOrdersRouter } from './routes/recurringOrders.js';

export const app = express();

app.disable('x-powered-by');

// Security headers on every response (helmet): no MIME-type guessing,
// no framing by other sites, a strict referrer policy, and the
// Content-Security-Policy from security.js.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false, // exactly the list in security.js, nothing hidden
      directives: CSP_DIRECTIVES,
    },
  })
);
app.use(express.json({ limit: '100kb' })); // reads JSON request bodies into req.body
app.use(cookieParser());                   // reads cookies into req.cookies

// Product pictures are public files (photos of medicine boxes), served
// without a login. Uploaded pictures first, then the seed pictures.
app.use(
  '/api/product-images',
  express.static(config.productImagesDir, { maxAge: '1d' }),
  express.static(config.seedImagesDir, { maxAge: '1d' })
);

// Every route lives under /api. The role check is the first thing each
// route does (see allow() in middleware/auth.js and docs/API.md).
app.use('/api/auth', authRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/products', productsRouter);
app.use('/api/batches', batchesRouter);
app.use('/api/alerts', alertsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/suppliers', suppliersRouter);
app.use('/api/purchase-orders', purchaseOrdersRouter);
app.use('/api/sales', salesRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/users', usersRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/pharmacy', pharmacyRouter, publicReviewsRouter);
// The owner area: every router below checks admin-only itself.
app.use('/api/owner', ownerRouter, ownerAnalyticsRouter, ownerReportsRouter, ownerMeetingsRouter, ownerReviewsRouter);
app.use('/api/me', meRouter, myMeetingsRouter);
app.use('/api/orders', orderReviewRouter);
app.use('/api/waiting-list', waitingListRouter);
app.use('/api/recurring-orders', recurringOrdersRouter);

// No route matched.
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This address does not exist.' } });
});

// The one place where errors become responses. Express 5 sends any error
// thrown in a route (also in an async route) here, so route handlers need
// no try/catch. The answer always has the same shape:
//   { "error": { "code": "...", "message": "...", "details": { field: message } } }
app.use((err, req, res, next) => {
  // Errors we threw on purpose.
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        message_i18n: err.messageI18n, // optional { template, vars } for the browser to translate
        details: err.details,
        details_i18n: err.detailsI18n,
      },
    });
  }
  // Upload problems reported by Multer (for example a picture over 2 MB).
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'The picture is too large. The maximum is 2 MB.' : 'The file could not be uploaded.';
    return res.status(400).json({ error: { code: 'INVALID_FILE', message } });
  }
  // The request body was not valid JSON.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'The request body is not valid JSON.' } });
  }
  // Anything else is a bug or a database problem. Log it for us, but do
  // not show internal details (SQL, file paths) to the user.
  console.error(err);
  res.status(500).json({
    error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server. Please try again.' },
  });
});

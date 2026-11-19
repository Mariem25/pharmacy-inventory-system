// One error class for every "expected" failure (bad input, not allowed,
// not enough stock...). The error handler at the bottom of app.js turns it
// into the same JSON shape every time:
//   { "error": { "code": "INSUFFICIENT_STOCK", "message": "..." } }
export class AppError extends Error {
  constructor(status, code, message, details, detailsI18n) {
    super(message);
    this.status = status;   // HTTP status, e.g. 400, 403, 404, 409
    this.code = code;       // short machine-readable name
    this.details = details; // optional, e.g. which form fields are wrong
    this.detailsI18n = detailsI18n; // optional: { field: { template, vars } } so the browser can translate
  }
}

export const badRequest = (message, details, detailsI18n) => new AppError(400, 'VALIDATION_ERROR', message, details, detailsI18n);
export const notFound = (what) => new AppError(404, 'NOT_FOUND', `${what} not found.`);

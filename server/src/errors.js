// One error class for every "expected" failure (bad input, not allowed,
// not enough stock...). The error handler at the bottom of app.js turns it
// into the same JSON shape every time:
//   { "error": { "code": "INSUFFICIENT_STOCK", "message": "..." } }
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;   // HTTP status, e.g. 400, 403, 404, 409
    this.code = code;       // short machine-readable name
    this.details = details; // optional, e.g. which form fields are wrong
  }
}

export const badRequest = (message, details) => new AppError(400, 'VALIDATION_ERROR', message, details);
export const notFound = (what) => new AppError(404, 'NOT_FOUND', `${what} not found.`);

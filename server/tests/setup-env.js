// Imported FIRST by tests/helpers.js, before any file from src/.
// It points the app at the test database. dotenv does not overwrite a
// variable that is already set, so DB_NAME from server/.env is ignored
// during tests and the real `pharmacy` data is never touched.
process.env.DB_NAME = 'pharmacy_test';

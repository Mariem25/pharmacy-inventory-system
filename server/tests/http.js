// Shared helpers for tests that go through real HTTP requests.
//
//   const http = await startTestServer();     // in before()
//   const cookie = await http.login('admin');  // test users from helpers.js
//   const result = await http.api('GET', '/api/owner/employees', { cookie });
//   await http.stop();                         // in after()
import bcrypt from 'bcrypt';
import { pool } from './helpers.js';
import { app } from '../src/app.js';

export const PASSWORD = 'test-password-1';

export async function startTestServer() {
  // Give every test user a real bcrypt hash so they can log in.
  const hash = await bcrypt.hash(PASSWORD, 4); // 4 rounds: fast, fine for tests
  await pool.query('UPDATE users SET password_hash = ?', [hash]);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s)); // port 0 = any free port
  });
  const baseUrl = `http://localhost:${server.address().port}`;

  // Sends a request and returns { status, body, headers, setCookie }.
  async function api(method, path, { cookie, json, form } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    let body;
    if (json) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      body = form;
    }
    const response = await fetch(baseUrl + path, { method, headers, body });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    return {
      status: response.status,
      body: isJson ? await response.json() : await response.text(),
      headers: response.headers,
      setCookie: response.headers.get('set-cookie'),
    };
  }

  // Logs in as `<role>@test.example` (or any email) and returns the cookie.
  async function login(roleOrEmail) {
    const email = roleOrEmail.includes('@') ? roleOrEmail : `${roleOrEmail}@test.example`;
    const result = await api('POST', '/api/auth/login', { json: { email, password: PASSWORD } });
    if (result.status !== 200) throw new Error(`login as ${email} failed: ${result.status}`);
    return result.setCookie.split(';')[0];
  }

  const stop = () => new Promise((resolve) => server.close(resolve));
  return { api, login, stop, baseUrl };
}

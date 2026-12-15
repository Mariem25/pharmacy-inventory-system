// The Content-Security-Policy: which sources the browser may load things
// from. Anything not listed is blocked, so an injected <script> pointing at
// another site, or an injected iframe, does not run.
//
// Used in two places, so they can never disagree:
//   * server/src/app.js     every API response (through helmet)
//   * client/vite.config.js the built app served by "npm run preview"
// This file imports nothing, so the client config can import it too.
export const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"], // by default, only our own address
  scriptSrc: ["'self'"], // no inline scripts, no scripts from other sites
  // React sets some styles inline (style={{ ... }}); the risk of inline CSS is low.
  styleSrc: ["'self'", "'unsafe-inline'"],
  // Our own pictures, plus data: and blob: for the preview of a picture
  // chosen on the product form before it is uploaded.
  imgSrc: ["'self'", 'data:', 'blob:'],
  fontSrc: ["'self'"], // Inter is bundled with the app (@fontsource)
  connectSrc: ["'self'"], // fetch() only to our own /api
  frameSrc: ['https://www.openstreetmap.org'], // the map on the pharmacy pages
  objectSrc: ["'none'"], // no Flash or other plugins
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'self'"], // other sites may not show our pages in a frame
};

// "default-src 'self'; script-src 'self'; ..." as one header value.
export function cspHeaderValue() {
  return Object.entries(CSP_DIRECTIVES)
    .map(([name, values]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} ${values.join(' ')}`)
    .join('; ');
}

// Talks to the server. A copy of the site without a server never calls these.

export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** What to tell the visitor. Codes without a message of their own get the general one. */
export function errorText({ t, site }, error) {
  const code = error instanceof ApiError && Object.hasOwn(site.errors, error.code) ? error.code : 'server';
  return t(`errors.${code}`);
}

export async function call(method, path, body) {
  let response;
  try {
    response = await fetch(`api/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? 'server');
  return data;
}

/** What this copy of the site can do: { server, ai }. Offline, the last answer is used. */
export async function loadConfig() {
  try {
    const config = await (await fetch('config.json', { cache: 'no-store' })).json();
    try { localStorage.setItem('edusetu.config', JSON.stringify(config)); } catch { /* Not important. */ }
    return config;
  } catch {
    try { return JSON.parse(localStorage.getItem('edusetu.config')) ?? { server: false }; } catch { return { server: false }; }
  }
}

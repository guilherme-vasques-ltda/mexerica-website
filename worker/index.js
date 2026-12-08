// mexerica-site: serve os arquivos estáticos e acrescenta os cabeçalhos de segurança.
// /privacidade, /termos e /subprocessadores (com ou sem barra) abrem as páginas legais em português direto, sem redirecionar.
const LEGAL = {
  "/privacy": "/privacy/",
  "/privacidade": "/privacidade/",
  "/terms": "/terms/",
  "/termos": "/termos/",
  "/subprocessors": "/subprocessors/",
  "/subprocessadores": "/subprocessadores/",
  "/es/subprocessors": "/es/subprocessors/",
  "/security": "/security/",
  "/seguranca": "/seguranca/",
  "/es/security": "/es/security/",
};

// /docs, /pt/docs e /es/docs (e tudo abaixo) foram para a documentação em docs.mexerica.app: 301 para o mesmo assunto quando ele existe lá, senão para a raiz.
const DOCS = "https://docs.mexerica.app";
const DOCS_PAGES = {
  "/docs/start": "/usuarios/comecar",
  "/docs/routines": "/features/routines",
};

// As páginas são HTML estático; os scripts são /assets/site.js (sem eval) e o gtm.js/gtag.js do Google,
// que o site.js injeta quando GTM_ID ou GA_ID está preenchido. Nada de script inline.
// Os estilos ainda vêm em atributos style e num <style> por página: por isso 'unsafe-inline' em style-src.
// Os hosts do Google seguem a orientação oficial de CSP do gtag/gtm; o Himetrica usa cdn.himetrica.com
// para o tracker.js e app.himetrica.com para a coleta (fetch e sendBeacon);
// us.i.posthog.com recebe só o evento de erro de JavaScript (fetch de site.js, desligado enquanto POSTHOG_KEY estiver vazio).
// download.mexerica.app serve os feeds latest*.yml que /download lê (fetch de download.js, só leitura, sem credenciais).
const CSP = [
  "default-src 'none'",
  "script-src 'self' https://www.googletagmanager.com https://cdn.himetrica.com https://clerk.mexerica.app https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com https://img.clerk.com",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://app.himetrica.com https://clerk.mexerica.app https://us.i.posthog.com https://download.mexerica.app",
  "frame-src https://challenges.cloudflare.com",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");

const HEADERS = {
  "Content-Security-Policy": CSP,
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
    const docsKey = key.replace(/^\/(?:pt|es)(?=\/docs(?:\/|$))/, "");
    if (docsKey === "/docs" || docsKey.startsWith("/docs/")) {
      return new Response(null, {
        status: 301,
        headers: { ...HEADERS, Location: DOCS + (Object.hasOwn(DOCS_PAGES, docsKey) ? DOCS_PAGES[docsKey] : "/") },
      });
    }
    const target = LEGAL[key];
    if (target && target !== url.pathname) {
      url.pathname = target;
      request = new Request(url, request);
    }
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
    return out;
  },
};

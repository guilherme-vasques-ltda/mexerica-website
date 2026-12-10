// Checagem do site. Uso: `npx wrangler dev` em um terminal e `node tools/check.mjs [url]` em outro.
// Sem URL usa http://127.0.0.1:8787. Também serve para conferir a produção: `node tools/check.mjs https://mexerica.app`.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const base = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");
const root = new URL("..", import.meta.url).pathname;
const siteDir = join(root, "site");
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FALHA"} ${msg}`); if (!cond) fails++; };

// 0. Lista de permissão: o wrangler.jsonc publica estritamente ./site.
const wrangler = readFileSync(join(root, "wrangler.jsonc"), "utf8").replace(/\/\/[^\n]*/g, "");
const cfg = JSON.parse(wrangler);
ok(cfg.assets?.directory === "./site", "wrangler.jsonc: assets.directory === \"./site\" (lista de permissão)");

// 0b. Trava fail-closed: se assets.directory voltar a \".\" por engano, o .assetsignore da raiz
//     (com só \"*\") bloqueia a publicação inteira em vez de vazar arquivos do repositório.
const assetsignore = existsSync(join(root, ".assetsignore")) ? readFileSync(join(root, ".assetsignore"), "utf8").trim() : "";
ok(assetsignore === "*", ".assetsignore na raiz: só \"*\" (trava fail-closed)");

// Arquivos publicados: tudo dentro de site/ (raiz publicada).
const files = [];
(function walk(dir, rel) {
  for (const name of readdirSync(dir)) {
    const r = rel ? `${rel}/${name}` : name;
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p, r) : files.push(r);
  }
})(siteDir, "");
const html = files.filter((f) => f.endsWith(".html"));
// Páginas da lista de espera da nuvem, em PR separado: o link vindo da página de planos é aceito até elas entrarem (remover depois).

// Nada fora de site/ é publicado: os arquivos do repositório não aparecem na lista.
for (const fora of ["README.md", "THIRD_PARTY.md", "wrangler.jsonc", "worker/index.js", "tools/check.mjs"]) {
  ok(!files.includes(fora), `${fora}: fora da lista de publicados`);
}

// 1. Arquivos de SEO/AEO publicados na raiz.
for (const seoFile of ["robots.txt", "sitemap.xml", "llms.txt"]) {
  ok(files.includes(seoFile), `${seoFile}: publicado na raiz`);
}

// 2. Conteúdo: sem e-mail pessoal, Gmail pessoal ou marcadores.
for (const f of html) {
  const s = readFileSync(join(siteDir, f), "utf8");
  ok(!/guilherme@|@gmail\.com/i.test(s), `${f}: sem guilherme@ nem @gmail.com`);
  ok(!/\[(DATE|ACCOUNT PAGE ADDRESS|ENDEREÇO DA PÁGINA DA CONTA)\]/.test(s), `${f}: sem marcadores`);
  // Links internos (relativos à raiz ou para mexerica.app) apontam para arquivos publicados.
  for (const [, href] of s.matchAll(/(?:href|src)="([^"#{]+)"/g)) {
    let path;
    if (href.startsWith("/")) path = href;
    else if (/^https:\/\/(www\.)?mexerica\.app(\/|$)/.test(href)) path = new URL(href).pathname;
    else continue;
    const clean = path.split("?")[0];
    const target = clean.endsWith("/") ? `${clean.slice(1)}index.html` : clean.slice(1);
    ok(files.includes(target) || files.includes(`${clean.slice(1)}/index.html`), `${f}: link ${href}`);
  }
}

// 3. Paridade de estilo, SEO e JSON-LD nas 3 línguas da landing.
const landings = ["index.html", "pt/index.html", "es/index.html"];
const styles = landings.map((f) => (readFileSync(join(siteDir, f), "utf8").match(/<style>[\s\S]*?<\/style>/) || [""])[0]);
ok(styles[0] && styles[0] === styles[1] && styles[1] === styles[2], "landing EN/PT/ES: <style> idêntico");
for (const f of landings) {
  const s = readFileSync(join(siteDir, f), "utf8");
  ok(s.includes('property="og:title"') && s.includes('property="og:description"') && s.includes('name="twitter:card"'), `${f}: Open Graph + Twitter Card completos`);
  const ld = s.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  let validLd = false;
  if (ld) {
    try {
      const parsed = JSON.parse(ld[1]);
      validLd = Array.isArray(parsed["@graph"]) && parsed["@graph"].length >= 3;
    } catch {}
  }
  ok(validLd, `${f}: JSON-LD válido (Organization + SoftwareApplication + FAQPage)`);
}

// 3b. Cena "Como funciona" (#how-it-works): as 3 línguas têm a seção com a mesma estrutura (mesmos bots, ajudantes
//     por bot e frases), carregam o CSS/JS próprios, sem "Donna"; o JS não usa innerHTML, eval nem endereço externo.
const cenas = landings.map((f) => {
  const s = readFileSync(join(siteDir, f), "utf8");
  const sec = (s.match(/<section id="how-it-works"[\s\S]*?<\/section>/) || [""])[0];
  ok(sec.includes("data-cena") && s.includes('href="/assets/cena-berga.css"') && s.includes('src="/assets/cena-berga.js"'), `${f}: seção #how-it-works com a cena e seus arquivos`);
  ok(!/donna/i.test(s), `${f}: sem "Donna"`);
  const bots = [...sec.matchAll(/<li class="cena-l-bot" data-bot="([a-z]+)">([\s\S]*?)<\/ul><\/li>/g)].map((m) => `${m[1]}:${(m[2].match(/<li>/g) || []).length}`);
  return [bots.join(" "), [...sec.matchAll(/<li data-bots="([^"]+)">/g)].map((m) => m[1]).join("|"), (sec.match(/data-t-[a-z]+=/g) || []).join(" ")].join(" / ");
});
ok(cenas[0].length > 40 && cenas[0] === cenas[1] && cenas[1] === cenas[2], `cena EN/PT/ES: mesma estrutura (${cenas[0]})`);
const cenaJs = readFileSync(join(siteDir, "assets/cena-berga.js"), "utf8") + readFileSync(join(siteDir, "assets/cena-berga.css"), "utf8");
ok(!/innerHTML|outerHTML|insertAdjacentHTML|\beval\b|new Function|https?:\/\/(?!www\.w3\.org\/2000\/svg)|donna/i.test(cenaJs), "assets/cena-berga.js/.css: sem innerHTML, eval, endereço externo nem \"Donna\"");
// A cena só existe a partir de 768 px: o CSS esconde a seção inteira abaixo disso, o JS usa o mesmo limite no matchMedia
// e o link do topo para #how-it-works tem uma cópia para #berga (mesmo texto) que só aparece no celular.
const cenaCss = readFileSync(join(siteDir, "assets/cena-berga.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const mqCel = cenaCss.match(/@media not all and \(min-width:768px\)\{((?:[^{}]*\{[^{}]*\})*)\}/);
const regrasCel = mqCel ? [...mqCel[1].matchAll(/([^{}]+)\{([^{}]*)\}/g)] : [];
ok(regrasCel.some((r) => r[1].split(",").map((x) => x.trim()).includes("#how-it-works") && /display:none/.test(r[2])), "assets/cena-berga.css: #how-it-works com display:none abaixo de 768 px");
ok(/window\.matchMedia\("\(min-width: 768px\)"\)/.test(readFileSync(join(siteDir, "assets/cena-berga.js"), "utf8")), "assets/cena-berga.js: só monta a cena com matchMedia(\"(min-width: 768px)\")");
for (const f of landings) {
  const s = readFileSync(join(siteDir, f), "utf8");
  const links = [...s.matchAll(/<a class="(cena-link(?:-cel)?)" href="(#[a-z-]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => m.slice(1, 4));
  const todos = (s.match(/href="#how-it-works"/g) || []).length;
  ok(todos === 1 && links.length === 2 && links[0][0] === "cena-link" && links[0][1] === "#how-it-works" && links[1][0] === "cena-link-cel" && links[1][1] === "#berga" && links[0][2] === links[1][2], `${f}: o único link para #how-it-works tem a cópia para #berga do celular`);
}

// 3c. O site não promete o que não existe: hoje o app só RECEBE texto no WhatsApp (responder/enviar/aprovar por lá está
//     fechado). Nenhuma página publicada pode afirmar resposta, envio ou aprovação pelo WhatsApp, nas 3 línguas.
const whatsappPromessa = /reads and replies|read and reply|answered its first conversation|answer customers on WhatsApp|message leads from its own number|on WhatsApp, or from|reach you in the app and on WhatsApp|lê e responde|ler e responder|responder a primeira conversa|responder clientes no WhatsApp|falar com leads pelo próprio número|no WhatsApp, ou de|lee y responde|leer y responder|responder su primera conversación|responder a clientes por WhatsApp|escribir a leads desde su propio número|en WhatsApp o desde/i;
for (const f of html) {
  const m = readFileSync(join(siteDir, f), "utf8").match(whatsappPromessa);
  ok(!m, `${f}: sem promessa de responder/enviar/aprovar pelo WhatsApp${m ? ` (achou "${m[0]}")` : ""}`);
}
// 3d. O bot de Atendimento/Customer Support (WhatsApp + Linear) não responde clientes: em todo trecho dele nas landings
//     (cartão de #team, demo e templates de criar bot, cartão do WhatsApp, cena), nada de "answer/reply/responde/respuesta".
//     O trecho vai da imagem dele (frutinhas/suporte-*) até o fim do cartão, template, seção ou item da lista da cena.
for (const f of landings) {
  const s = readFileSync(join(siteDir, f), "utf8");
  let n = 0, achou = [];
  for (const m of s.matchAll(/frutinhas\/suporte-/g)) {
    const fins = ["</article>", "</template>", "</section>", "</ul></li>"].map((t) => s.indexOf(t, m.index)).filter((i) => i > 0);
    const trecho = s.slice(m.index, Math.min(...fins)).replace(/<[^>]+>/g, " ");
    n++;
    const r = trecho.match(/\b(answer\w*|repl(y|ies|ied)|respond\w*)\b|respuesta|resposta|\bresponde\w*|answers? customers|tom da (sua )?marca|tono de (tu )?marca|brand(&#x27;|'|’)s tone|brand tone/i);
    if (r) achou.push(r[0]);
  }
  ok(n >= 7 && !achou.length, `${f}: bot de Atendimento não promete responder clientes (${n} trechos${achou.length ? `; achou "${achou.join('", "')}"` : ""})`);
  const frase = /answers? (today(&#x27;|'|’)s )?customers|respond(e|er) (a |os |as |a los )?clientes/i.exec(s);
  ok(!frase, `${f}: nenhuma frase promete responder clientes${frase ? ` (achou "${frase[0]}")` : ""}`);
}

// 3e. Mexerica Cloud (rascunho): páginas fora de busca, sem link de nenhum lugar, formulário inerte por padrão e sem script de terceiro.
const cloudPages = ["cloud/index.html", "pt/cloud/index.html", "es/cloud/index.html"];
const cloudOwn = [...cloudPages, "assets/cloud.css", "assets/cloud-waitlist.js"];
for (const f of cloudPages) {
  ok(files.includes(f), `${f}: publicado`);
  const s = readFileSync(join(siteDir, f), "utf8");
  ok(/<meta name="robots" content="noindex,nofollow">/.test(s), `${f}: noindex,nofollow`);
  ok(/<button type="submit" class="cw-btn" disabled>/.test(s) && !/<form[^>]*\saction=/.test(s), `${f}: formulário desligado (botão desativado, sem action)`);
  ok(/href="\/(?:pt\/|es\/)?(?:privacy|privacidade)\/"/.test(s) && /type="checkbox"/.test(s), `${f}: caixa de consentimento com link da política`);
  const scripts = [...s.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  ok(scripts.length === 1 && scripts[0] === "/assets/cloud-waitlist.js", `${f}: só o script próprio (${scripts.join(", ") || "nenhum"})`);
}
const cloudJs = readFileSync(join(siteDir, "assets/cloud-waitlist.js"), "utf8");
ok(/^var ENDPOINT = "(\/[^"]*)?";$/m.test(cloudJs), "assets/cloud-waitlist.js: ENDPOINT vazio (desligado) ou caminho da mesma origem");
ok(!/innerHTML|outerHTML|insertAdjacentHTML|\beval\b|new Function|https?:\/\//.test(cloudJs), "assets/cloud-waitlist.js: sem innerHTML, eval nem endereço externo");
for (const f of files.filter((x) => /\.(html|txt|xml|js|css)$/.test(x) && !cloudOwn.includes(x))) {
  const s = readFileSync(join(siteDir, f), "utf8");
  ok(!/\/cloud\/?["'<\s)]|cloud-waitlist|cloud\.css|Mexerica Cloud/i.test(s), `${f}: não menciona a página Mexerica Cloud`);
}

// 3f. Página de planos (rascunho): existe nas 3 línguas, com noindex,nofollow, sem canonical nem hreflang, sem link de
//     pagamento, e nada a anuncia: nenhuma outra página, o sitemap.xml, o llms.txt nem o robots.txt a citam.
const planos = ["plans/index.html", "pt/plans/index.html", "es/plans/index.html"];
const precos = { "plans/index.html": { light: "USD 9", power: "USD 25", teams: "USD 29" }, "pt/plans/index.html": { light: "R$ 29", power: "R$ 79", teams: "R$ 99" }, "es/plans/index.html": { light: "USD 9", power: "USD 25", teams: "USD 29" } };
for (const f of planos) {
  ok(files.includes(f), `${f}: existe`);
  const s = readFileSync(join(siteDir, f), "utf8");
  ok(/<meta name="robots" content="noindex,nofollow">/.test(s), `${f}: noindex,nofollow`);
  ok(!/rel="canonical"|hreflang="x-default"|rel="alternate"/.test(s), `${f}: sem canonical nem alternates`);
  ok(!/\bMEXE-\d|claude|gpt|gemini|capy/i.test(s), `${f}: sem texto de bastidor`);
  ok(s.includes('href="/plans/"') && s.includes('href="/pt/plans/"') && s.includes('href="/es/plans/"'), `${f}: seletor de idioma entre as 3 línguas`);
  const secao = (id) => s.match(new RegExp('id="plan-' + id + '"[\\s\\S]*?<\\/section>'))?.[0] ?? "";
  ok(["light", "power", "teams"].every((id) => !/<a\b|href=/.test(secao(id)) && /<button[^>]*\sdisabled(?=[\s>])[^>]*>[^<]+<\/button>/.test(secao(id))), `${f}: botões do Light, do Power e do Teams desativados, sem link`);
  ok(!/cloud|nuvem|nube|\bssh\b/i.test(s.replace(/<head>[\s\S]*?<\/head>/, "")), `${f}: sem cloud, nuvem nem SSH no texto`);
  ok(!/composio|plugin/i.test(s), `${f}: não cita o Composio nem plugins`);
  ok(/limite inteligente|límite inteligente|smart limit/.test(secao("power")) && /limite inteligente|límite inteligente|smart limit/.test(secao("teams")), `${f}: Power e Teams com IA incluída e limite inteligente`);
  ok(/<li>(Everything in Power|Tudo do Power|Todo lo de Power)<\/li>/.test(secao("teams")), `${f}: o Teams parte do Power`);
  ok(!/\btokens?\b|R\$ 49|USD 19|uso justo|fair use|uso justo|classif/i.test(s), `${f}: sem número de token, preço antigo, uso justo nem classificador`);
  const externos = [...s.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]);
  ok(externos.every((h) => /^https:\/\/(github\.com\/guilherme-vasques-ltda\/mexerica-power|accounts\.mexerica\.app\/waitlist|web\.mexerica\.app\/|docs\.mexerica\.app\/(features\/routines)?)$/.test(h)), `${f}: sem link de pagamento (só GitHub, lista de espera, login e documentação)`);
  const tagLivre = { "plans/index.html": "Free", "pt/plans/index.html": "Livre", "es/plans/index.html": "Libre" }[f];
  ok(["free", "light", "power", "teams"].every((id) => secao(id).includes('<span class="tag-livre">' + tagLivre + '</span>')), `${f}: tag "${tagLivre}" dos conectores livres em todos os cartões`);
  ok(Object.entries(precos[f]).every(([id, p]) => secao(id).includes(p)), `${f}: preço de cada plano (Light, Power e Teams)`);
}
for (const f of [...html.filter((x) => !planos.includes(x)), "sitemap.xml", "llms.txt", "robots.txt"]) {
  ok(!/\/plans\b/.test(readFileSync(join(siteDir, f), "utf8")), `${f}: não cita a página de planos`);
}

// 3g. Erros de JavaScript no PostHog (site.js): desligado sem chave (nenhuma requisição), sem cookie nem storage, sem SDK, e as páginas legais citam o provedor.
const siteJs = readFileSync(join(siteDir, "assets/site.js"), "utf8");
const ini = siteJs.indexOf("// 10. erros de JavaScript no PostHog");
const fim = siteJs.indexOf("var GTM_ID");
const erroBloco = ini >= 0 && fim > ini ? siteJs.slice(ini, fim) : "";
ok(/^var POSTHOG_KEY = "(phc_[A-Za-z0-9]+)?";$/m.test(erroBloco) && /^var POSTHOG_HOST = "https:\/\/us\.i\.posthog\.com";$/m.test(erroBloco), "assets/site.js: POSTHOG_KEY vazia (desligado) ou chave pública phc_, e host fixo");
ok(!/document\.cookie|localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|innerHTML|eval\b|navigator\.|document\.referrer|\.userAgent/.test(erroBloco), "assets/site.js (erros de JS): sem cookie, storage, referrer, user agent nem eval");
function rodaErros(chave) {
  const handlers = {}, chamadas = [];
  let acessoProibido = 0;
  const janela = {
    fetch: (url, opts) => { chamadas.push({ url, opts }); return Promise.resolve({}); },
    addEventListener: (nome, fn) => { handlers[nome] = fn; },
  };
  const doc = { documentElement: { lang: "pt-BR" } };
  for (const k of ["cookie", "referrer"]) Object.defineProperty(doc, k, { get() { acessoProibido++; return ""; }, set() { acessoProibido++; } });
  const ctx = {
    window: janela, document: doc, fetch: janela.fetch, URL, JSON, String, Array, Uint8Array,
    location: { href: "https://mexerica.app/pt/docs/?q=1#x", origin: "https://mexerica.app", pathname: "/pt/docs/" },
    crypto: { getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; } },
  };
  for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(ctx, k, { get() { acessoProibido++; return {}; } });
  vm.runInNewContext(erroBloco.replace(/^var POSTHOG_KEY = ".*";$/m, 'var POSTHOG_KEY = "' + chave + '";'), ctx);
  return { handlers, chamadas, acesso: () => acessoProibido };
}
const desl = rodaErros("");
ok(!desl.handlers.error && !desl.handlers.unhandledrejection && desl.chamadas.length === 0, "erros de JS desligado (sem chave): nenhum listener e nenhuma requisição");
const lig = rodaErros("phc_chavedeteste");
lig.handlers.error({ filename: "https://mexerica.app/assets/site.js", lineno: 42, message: "falha HTTPS://a.com/?t=1 em a@b.co " + "x".repeat(300), error: { name: "TypeError" } });
lig.handlers.error({ filename: "", lineno: 0, message: "Script error.", error: null });
lig.handlers.error({ filename: "https://mexerica.app/assets/site.js", lineno: 42, message: "falha HTTPS://a.com/?t=1 em a@b.co " + "x".repeat(300), error: { name: "TypeError" } });
lig.handlers.error({ filename: "https://www.googletagmanager.com/gtm.js", lineno: 1, message: "de terceiro", error: null });
ok(lig.chamadas.length === 1, "erros de JS ligado: erro repetido vira um só evento e erro de script de terceiro é ignorado (" + lig.chamadas.length + ")");
const ev = lig.chamadas[0] ? JSON.parse(lig.chamadas[0].opts.body) : {};
const p = ev.properties || {};
ok(lig.chamadas[0]?.url === "https://us.i.posthog.com/i/v0/e/?ip=0" && lig.chamadas[0].opts.credentials === "omit" && lig.chamadas[0].opts.referrerPolicy === "no-referrer", "erros de JS: envia ao host de captura com ip=0, sem credenciais nem referrer");
ok(ev.event === "$exception" && /^[0-9a-f]{32}$/.test(ev.distinct_id) && p.$process_person_profile === false && p.page_path === "/pt/docs/" && p.page_lang === "pt-BR" && p.script_file === "/assets/site.js" && p.script_line === 42 && p.$exception_list?.[0]?.type === "TypeError" && p.$exception_list[0].value.length <= 200 && /^falha \[url\] em \[email\] /.test(p.$exception_list[0].value) && !/:\/\/|@/.test(p.$exception_list[0].value), "erros de JS: só as propriedades previstas (mensagem curta sem URL/e-mail, nome, arquivo, linha, idioma, caminho sem query)");
ok(Object.keys(p).sort().join() === "$exception_list,$process_person_profile,page_lang,page_path,script_file,script_line", "erros de JS: nenhuma outra propriedade");
for (let i = 0; i < 10; i++) lig.handlers.unhandledrejection({ reason: new Error("falha " + i) });
ok(lig.chamadas.length === 5, "erros de JS: no máximo 5 eventos por carga (" + lig.chamadas.length + ")");
ok(new Set(lig.chamadas.map((x) => JSON.parse(x.opts.body).distinct_id)).size === 1, "erros de JS: o mesmo distinct_id aleatório durante a carga da página");
ok(lig.acesso() === 0, "erros de JS: não toca em cookie, referrer nem storage");
for (const [f, nome] of [["privacy", "PostHog"], ["privacidade", "PostHog"], ["es/privacy", "PostHog"], ["subprocessors", "PostHog"], ["subprocessadores", "PostHog"], ["es/subprocessors", "PostHog"]]) {
  const s = readFileSync(join(siteDir, f, "index.html"), "utf8");
  ok(s.includes(nome) && /turned off|not active|desligado|não ativo|desactivado|no activo/.test(s), f + ": cita " + nome + " e a captura do site como desligada");
  ok(!/drops the IP|descarta o endereço IP|descarta la dirección IP|United States|Estados Unidos|Estados Unidos/.test((s.match(/<tr><td>PostHog, Inc\.<\/td>[\s\S]*?<\/tr>/g) || [s.slice(s.indexOf("PostHog"))]).join(" ")), f + ": não afirma descarte de IP nem região do PostHog");
  ok(/PostHog, Inc\./.test(s) && /hash/.test(s), f + ": PostHog, Inc. e identificador com hash da telemetria do app");
}

// 4. Rotas no servidor (wrangler dev, produção ou worker local se 8787 não estiver aberto).
import worker from "../worker/index.js";
const mockEnv = {
  ASSETS: {
    async fetch(req) {
      const p = new URL(req.url).pathname;
      const target = p.endsWith("/") ? `${p.slice(1)}index.html` : p.slice(1);
      if (files.includes(target)) {
        return new Response(readFileSync(join(siteDir, target)), { status: 200 });
      }
      return new Response(readFileSync(join(siteDir, "404.html")), { status: 404 });
    },
  },
};
async function get(path) {
  try {
    return await fetch(base + path, { redirect: "manual" });
  } catch (err) {
    if (!process.argv[2]) return worker.fetch(new Request(base + path), mockEnv);
    throw err;
  }
}

const legal = { "/privacy": "Privacy Policy", "/privacidade": "Política de Privacidade", "/terms": "Terms of Use", "/termos": "Termos de Uso" };
const deletionPages = [
  ["/delete-account", "Delete your Mexerica account", "privacy", "en"],
  ["/pt/delete-account", "Excluir sua conta Mexerica", "privacidade", "pt-BR"],
  ["/es/delete-account", "Eliminar tu cuenta de Mexerica", "es/privacy", "es"],
];
for (const [path, title, privacy, lang] of deletionPages) {
  legal[path] = title;
  const policy = readFileSync(join(siteDir, privacy, "index.html"), "utf8");
  ok(policy.includes(`href="${path}/"`), `${privacy}: link para ${path}/`);
  const page = readFileSync(join(siteDir, path.slice(1), "index.html"), "utf8");
  ok(page.includes(`<html lang="${lang}">`) && page.includes(`href="/${privacy}/"`), `${path}/: idioma e link de privacidade`);
  ok(deletionPages.every(([other]) => page.includes(`href="${other}/"`)), `${path}/: navegação nos três idiomas`);
  ok(page.includes('href="mailto:privacy@mexerica.app?subject=') && !/<(?:script|form)\b/i.test(page), `${path}/: pedido por e-mail sem login nem script`);
}
// O CI roda este arquivo também contra o pacote fixado, que ainda não tem a página de subprocessadores: as rotas novas só valem quando o pacote a traz.
if (files.includes("subprocessors/index.html")) Object.assign(legal, { "/subprocessors": "Subprocessors", "/subprocessadores": "Subprocessadores", "/es/subprocessors": "Subencargados del tratamiento" });
if (files.includes("security/index.html")) Object.assign(legal, { "/security": "Security", "/seguranca": "Segurança", "/es/security": "Seguridad" });
for (const [p, text] of Object.entries(legal)) {
  for (const path of [p, `${p}/`]) {
    const r = await get(path);
    const body = await r.text();
    ok(r.status === 200 && body.includes(text), `${path}: 200 sem redirecionar (${r.status})`);
  }
}
// 4a. Subprocessadores: três modos (sem quarto modo), Cloud sem tabela de fornecedores, só fornecedor com evidência e sem segredo.
const subprocPaginas = { "subprocessors/index.html": ["privacy/index.html", "terms/index.html"], "subprocessadores/index.html": ["privacidade/index.html", "termos/index.html"], "es/subprocessors/index.html": ["es/privacy/index.html", "es/terms/index.html"] };
for (const [f, legais] of Object.entries(subprocPaginas)) {
  if (!files.includes(f)) continue;
  const corpo = (readFileSync(join(siteDir, f), "utf8").match(/<main[\s\S]*<\/main>/) || [""])[0];
  const aposCloud = corpo.slice(corpo.indexOf('id="cloud"'));
  ok((corpo.match(/<h2 id="(site|self-hosted|cloud)"/g) || []).length === 3 && !aposCloud.includes("<table"), f + ": três modos (site, self-hosted, cloud) e Cloud sem tabela de fornecedores");
  ok(corpo.includes("<table") && !/Stripe|Resend|OpenAI|Anthropic|APNs|FCM|Facebook|YouTube|Google Ads/.test(corpo), f + ": só fornecedores com evidência de uso");
  ok(!/hm_[0-9a-f]{16}|GTM-[A-Z0-9]+|G-[A-Z0-9]{6,}|data-api-key|\b\d{1,3}(\.\d{1,3}){3}\b/.test(corpo), f + ": sem chave, ID de contêiner nem IP no corpo");
  const rota = "/" + f.replace("index.html", "");
  for (const l of legais) ok(readFileSync(join(siteDir, l), "utf8").includes('href="' + rota + '"'), l + ": link para " + rota + " no texto");
}
const home = await get("/");
ok(home.status === 200, `/: 200 (${home.status})`);

// 4b. Rotas públicas principais: 200 direto, sem redirecionar.
for (const path of ["/", "/pt/", "/es/", "/about/", "/routines/", "/vs/", "/pt/routines/", "/pt/vs/", "/es/routines/", "/es/vs/", "/download/", "/pt/download/", "/es/download/", "/cloud/", "/pt/cloud/", "/es/cloud/", "/assets/cloud.css", "/assets/cloud-waitlist.js", "/robots.txt", "/sitemap.xml", "/llms.txt", "/assets/site.js", "/assets/routines.js"]) {
  const r = await get(path);
  ok(r.status === 200, `${path}: 200 sem redirecionar (${r.status})`);
}

// 4b2. /docs saiu do site: 301 para docs.mexerica.app nas três línguas, sem sobrar página nem link interno.
const docsRedirects = {
  "/docs": "/", "/docs/": "/", "/docs/start/": "/usuarios/comecar", "/pt/docs/start": "/usuarios/comecar", "/es/docs/start/": "/usuarios/comecar",
  "/docs/routines/": "/features/routines", "/pt/docs/": "/", "/es/docs/": "/", "/es/docs/memory/": "/", "/pt/docs/who-answers": "/",
};
for (const [path, destino] of Object.entries(docsRedirects)) {
  const r = await get(path);
  ok(r.status === 301 && r.headers.get("location") === "https://docs.mexerica.app" + destino, `${path}: 301 para docs.mexerica.app${destino} (${r.status} ${r.headers.get("location")})`);
}
ok(!(await get("/docsx/")).headers.get("location"), "/docsx/: não é redirecionado");
ok(!files.some((f) => /^(?:(?:pt|es)\/)?docs\//.test(f)), "site/docs, site/pt/docs e site/es/docs não existem mais");
for (const f of [...html, "sitemap.xml", "llms.txt"]) {
  ok(!/https:\/\/mexerica\.app\/(?:(?:pt|es)\/)?docs\b|href="\/(?:(?:pt|es)\/)?docs\b/.test(readFileSync(join(siteDir, f), "utf8")), `${f}: sem link para /docs do próprio site`);
}

// 4c. Nada fora de site/ é publicado: tudo isso responde 404.
for (const path of [
  "/pagina-que-nao-existe",
  "/README.md",
  "/THIRD_PARTY.md",
  "/wrangler.jsonc",
  "/worker/index.js",
  "/tools/check.mjs",
  "/package.json",
  "/site/",
  "/site/index.html",
]) {
  const r = await get(path);
  ok(r.status === 404, `${path}: 404 (${r.status})`);
}

// 5. Cabeçalhos de segurança em página e em 404.
for (const path of ["/", "/termos", "/pagina-que-nao-existe"]) {
  const h = (await get(path)).headers;
  const csp = h.get("content-security-policy") || "";
  ok(csp.includes("frame-ancestors 'none'") && csp.includes("default-src 'none'") && !/script-src[^;]*unsafe-inline/.test(csp), `${path}: CSP`);
  ok(/connect-src[^;]* https:\/\/us\.i\.posthog\.com(;| |$)/.test(csp) && !/script-src[^;]*posthog/.test(csp), path + ": CSP libera o host de captura do PostHog só em connect-src");
  ok(/max-age=\d{7,}/.test(h.get("strict-transport-security") || ""), `${path}: HSTS`);
  ok(h.get("x-content-type-options") === "nosniff", `${path}: nosniff`);
  ok(!!h.get("referrer-policy"), `${path}: Referrer-Policy`);
  ok(!!h.get("permissions-policy"), `${path}: Permissions-Policy`);
}

console.log(fails ? `\n${fails} falha(s)` : "\ntudo ok");
process.exit(fails ? 1 : 0);

// Mexerica /download: lê os feeds em /download/feeds/ (o Worker do site os busca em download.mexerica.app)
// e monta os links, que apontam direto para download.mexerica.app.
// Sem cookie, sem storage, sem innerHTML: monta tudo com textContent. Os textos seguem o idioma da página (html lang).
var TEXTOS = {
  "pt-BR": { versao: "Versão", breve: "Em breve.", seu: "Para o seu aparelho", locale: "pt-BR", procurando: "Procurando a versão mais recente…" },
  en: { versao: "Version", breve: "Coming soon.", seu: "For your device", locale: "en", procurando: "Looking for the latest version…" },
  es: { versao: "Versión", breve: "Próximamente.", seu: "Para tu equipo", locale: "es", procurando: "Buscando la versión más reciente…" },
};
var T = TEXTOS[document.documentElement.lang] || TEXTOS["pt-BR"];
var FEEDS = {
  mac: "/download/feeds/latest-mac.yml",
  windows: "/download/feeds/latest.yml",
  linux: "/download/feeds/latest-linux.yml",
};
var BASE = "https://download.mexerica.app/desktop/stable/";

function campo(nome, texto) {
  var m = texto.match(new RegExp("^" + nome + ":[ \\t]*([^\\r\\n]+)", "m"));
  return m ? m[1].trim().replace(/^'|'$/g, "") : "";
}

function tamanhoMB(bloco) {
  var m = bloco.match(/size:\s*(\d+)/);
  if (!m) return "";
  var mb = Math.round(Number(m[1]) / 1048576);
  return mb ? mb + " MB" : "";
}

function porSufixo(texto, sufixo) {
  var partes = texto.split(/^\s+-\s*url:\s*/m).slice(1);
  for (var i = 0; i < partes.length; i++) {
    var url = partes[i].split(/[\s\r\n]/)[0].replace(/^'|'$/g, "");
    if (url.slice(-sufixo.length) === sufixo) return { url: url, tamanho: tamanhoMB(partes[i]) };
  }
  return null;
}

function formataData(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(T.locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

function mostraErro(cartao) {
  var status = cartao.querySelector("[data-dl-status]");
  if (status) status.textContent = T.breve;
  var acoes = cartao.querySelector("[data-dl-actions]");
  if (acoes) acoes.hidden = true;
}

function preenche(cartao, versao, data, itens) {
  var status = cartao.querySelector("[data-dl-status]");
  var acoes = cartao.querySelector("[data-dl-actions]");
  var partes = [T.versao + " " + versao];
  if (data) partes.push(data);
  if (itens[0] && itens[0].tamanho) partes.push(itens[0].tamanho);
  if (status) status.textContent = partes.join(" · ");
  if (acoes) acoes.hidden = false;
  itens.forEach(function (item) {
    var a = cartao.querySelector('[data-dl-link="' + item.chave + '"]');
    if (a) { a.href = BASE + item.url; a.hidden = false; }
  });
}

function carrega(os, cartao) {
  fetch(FEEDS[os], { credentials: "omit", redirect: "manual", referrerPolicy: "no-referrer" })
    .then(function (r) { if (!r.ok) throw new Error("feed"); return r.text(); })
    .then(function (texto) {
      var versao = campo("version", texto);
      if (!versao) throw new Error("feed");
      var data = formataData(campo("releaseDate", texto));
      var itens = [];
      if (os === "mac") {
        var dmg = porSufixo(texto, ".dmg");
        if (dmg) itens.push({ chave: "dmg", url: dmg.url, tamanho: dmg.tamanho });
      } else if (os === "windows") {
        var exe = porSufixo(texto, ".exe");
        if (exe) itens.push({ chave: "exe", url: exe.url, tamanho: exe.tamanho });
      } else {
        var app = porSufixo(texto, ".AppImage");
        if (app) itens.push({ chave: "appimage", url: app.url, tamanho: app.tamanho });
        var deb = porSufixo(texto, ".deb");
        if (deb) itens.push({ chave: "deb", url: deb.url, tamanho: deb.tamanho });
      }
      if (!itens.length) throw new Error("feed");
      preenche(cartao, versao, data, itens);
    })
    .catch(function () { mostraErro(cartao); });
}

function meuSistema() {
  var ua = navigator.userAgent || "";
  var plat = navigator.platform || "";
  var toque = navigator.maxTouchPoints > 1;
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && toque)) return "ios";
  if (/Win64|Win32|Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  if (/Win/i.test(plat)) return "windows";
  if (/Mac|Darwin/i.test(plat)) return "mac";
  return "";
}

document.addEventListener("DOMContentLoaded", function () {
  ["mac", "windows", "linux"].forEach(function (os) {
    var cartao = document.querySelector('[data-os-card="' + os + '"]');
    if (cartao) carrega(os, cartao);
  });
  var meu = meuSistema();
  if (meu) {
    var cartao = document.querySelector('[data-os-card="' + meu + '"]');
    if (cartao) {
      cartao.classList.add("is-mine");
      var selo = document.createElement("span");
      selo.className = "dl-badge";
      selo.textContent = T.seu;
      cartao.insertBefore(selo, cartao.firstChild);
    }
  }
});

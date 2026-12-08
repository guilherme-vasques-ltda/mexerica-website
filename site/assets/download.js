// Mexerica /download: lê os feeds públicos em download.mexerica.app e monta os links da página.
// Sem cookie, sem storage, sem innerHTML: monta tudo com createElement/textContent.
var FEEDS = {
  mac: "https://download.mexerica.app/desktop/stable/latest-mac.yml",
  windows: "https://download.mexerica.app/desktop/stable/latest.yml",
  linux: "https://download.mexerica.app/desktop/stable/latest-linux.yml",
};
var BASE = "https://download.mexerica.app/desktop/stable/";

function campo(nome, texto) {
  var m = texto.match(new RegExp("^" + nome + ":[ \\t]*([^\\r\\n]+)", "m"));
  return m ? m[1].trim().replace(/^'|'$/g, "") : "";
}

function arquivoDoFeed(texto, sufixo) {
  var blocos = texto.match(/^\s+-\s*url:\s*([^\r\n]+)/gm) || [];
  for (var i = 0; i < blocos.length; i++) {
    var url = blocos[i].replace(/^\s+-\s*url:\s*/, "").trim().replace(/^'|'$/g, "");
    if (url.slice(-sufixo.length) === sufixo) return url;
  }
  return "";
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
  var meses = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
  return d.getUTCDate() + " de " + meses[d.getUTCMonth()] + " de " + d.getUTCFullYear();
}

function mostraErro(cartao) {
  var status = cartao.querySelector("[data-dl-status]");
  if (status) status.textContent = "Em breve.";
  var acoes = cartao.querySelector("[data-dl-actions]");
  if (acoes) acoes.hidden = true;
}

function preenche(cartao, versao, data, itens) {
  var status = cartao.querySelector("[data-dl-status]");
  var acoes = cartao.querySelector("[data-dl-actions]");
  var meta = cartao.querySelector("[data-dl-meta]");
  var partes = ["Versão " + versao];
  if (data) partes.push(data);
  if (itens[0] && itens[0].tamanho) partes.push(itens[0].tamanho);
  if (status) status.textContent = partes.join(" · ");
  if (acoes) acoes.hidden = false;
  if (meta) meta.textContent = partes.join(" · ");
  itens.forEach(function (item) {
    var a = cartao.querySelector('[data-dl-link="' + item.chave + '"]');
    if (a) { a.href = BASE + item.url; a.hidden = false; }
  });
}

function carrega(os, cartao) {
  fetch(FEEDS[os], { credentials: "omit", referrerPolicy: "no-referrer" })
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
  var ua = (navigator.userAgent || "") + " " + (navigator.platform || "");
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return /Android/i.test(ua) ? "android" : "ios";
  if (/Win/i.test(ua)) return "windows";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  if (/Mac|Darwin/i.test(ua)) return "mac";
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
      selo.textContent = "Para o seu aparelho";
      cartao.insertBefore(selo, cartao.firstChild);
    }
  }
});

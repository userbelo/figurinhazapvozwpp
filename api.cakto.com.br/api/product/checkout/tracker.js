/*
 * Cakto UTM (antes Cakto Analytics): script da página de vendas do produtor.
 *
 * Guarda as UTMs e o clique do anúncio da primeira página por 90 dias, no próprio site do
 * produtor, e os repassa a todo link de checkout da Cakto. Assim a venda fica com a campanha
 * mesmo quando o comprador navega pelo site, volta outro dia ou clica num botão sem UTM.
 * Também conta a visita da página no funil do produto. Nada aqui identifica o comprador:
 * o id do visitante é aleatório e só serve para contar visitantes únicos.
 *
 * Instalação: <script src="https://api.cakto.com.br/api/product/checkout/tracker.js" async></script>
 * Opcional: data-offer="ID" (oferta da contagem) e data-checkout-domains="checkout.meusite.com".
 */
(function () {
  'use strict';
  if (window.caktoTracker) return;

  var STORE_KEY = 'cakto_trk';
  var VISITOR_KEY = 'cakto_vid';
  var TTL_MS = 90 * 24 * 60 * 60 * 1000;
  var PARAMS = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
    'sck', 'src', 'fbclid', 'gclid', 'ttclid'
  ];
  var OFFER_RE = /^[A-Za-z0-9_-]{4,64}$/;
  var LOCALE_RE = /^[a-z]{2}(-[A-Za-z]{2})?$/;

  var script = document.currentScript;
  var apiOrigin = 'https://api.cakto.com.br/';
  try {
    if (script && script.src) apiOrigin = new URL(script.src).origin;
  } catch (e) { /* mantém o padrão */ }
  var attr = function (name) { return script ? script.getAttribute(name) : null; };
  var hosts = ['pay.cakto.com.br'];
  (attr('data-checkout-domains') || '').split(',').forEach(function (h) {
    h = h.trim().toLowerCase();
    if (h) hosts.push(h);
  });

  function storage() {
    try { return window.localStorage; } catch (e) { return null; }
  }

  function read(key) {
    var s = storage();
    try { return s ? s.getItem(key) : null; } catch (e) { return null; }
  }

  function write(key, value) {
    var s = storage();
    try { if (s) s.setItem(key, value); } catch (e) { /* storage cheio ou bloqueado */ }
  }

  function randomId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.floor(Math.random() * 16);
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  // Último toque com parâmetro vence: a página aberta sem UTM (direto, favorito) não apaga a
  // campanha que trouxe o visitante, mas um novo anúncio clicado a substitui.
  function captured() {
    var now = Date.now();
    var fromUrl = {};
    var found = false;
    var query = new URLSearchParams(window.location.search);
    PARAMS.forEach(function (key) {
      var value = query.get(key);
      if (value) { fromUrl[key] = value.slice(0, 255); found = true; }
    });
    if (found) {
      write(STORE_KEY, JSON.stringify({ at: now, params: fromUrl }));
      return fromUrl;
    }
    try {
      var stored = JSON.parse(read(STORE_KEY) || 'null');
      if (stored && stored.params && now - stored.at < TTL_MS) return stored.params;
    } catch (e) { /* valor corrompido: segue sem */ }
    return {};
  }

  var params = captured();

  var visitorId = read(VISITOR_KEY);
  if (!visitorId) {
    visitorId = randomId();
    write(VISITOR_KEY, visitorId);
  }

  function isCheckout(url) {
    return hosts.indexOf(url.hostname.toLowerCase()) !== -1;
  }

  // Só completa: parâmetro que o link já tem foi posto pelo produtor e fica como está. Link com
  // alguma UTM própria não recebe as outras, para não misturar duas campanhas na mesma venda.
  function decorate(href) {
    var url;
    try { url = new URL(href, window.location.href); } catch (e) { return href; }
    if (!isCheckout(url)) return href;
    var ownUtm = false;
    url.searchParams.forEach(function (_, key) { if (key.indexOf('utm_') === 0) ownUtm = true; });
    Object.keys(params).forEach(function (key) {
      if (ownUtm && key.indexOf('utm_') === 0) return;
      if (!url.searchParams.has(key)) url.searchParams.set(key, params[key]);
    });
    return url.toString();
  }

  function offerFrom(href) {
    var url;
    try { url = new URL(href, window.location.href); } catch (e) { return null; }
    if (!isCheckout(url)) return null;
    var parts = url.pathname.split('/').filter(Boolean);
    for (var i = parts.length - 1; i >= 0; i--) {
      if (OFFER_RE.test(parts[i]) && !LOCALE_RE.test(parts[i])) return parts[i];
    }
    return null;
  }

  function decorateAll() {
    var links = document.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var next = decorate(links[i].href);
      if (next !== links[i].href) links[i].href = next;
    }
  }

  // Botão criado depois do carregamento (pop-up, construtor de página) também sai com as UTMs.
  document.addEventListener('click', function (event) {
    var el = event.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (el && el.href) {
      var next = decorate(el.href);
      if (next !== el.href) el.href = next;
    }
  }, true);

  function device() {
    var ua = navigator.userAgent || '';
    if (/iPad|Tablet/i.test(ua)) return 'tablet';
    if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
    return 'desktop';
  }

  function countView() {
    var offer = attr('data-offer');
    if (!offer) {
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length && !offer; i++) offer = offerFrom(links[i].href);
    }
    if (!offer || !OFFER_RE.test(offer)) return;
    var body = JSON.stringify({
      sessionId: visitorId,
      events: [{
        type: 'page_view',
        device: device(),
        utmSource: params.utm_source || null,
        utmCampaign: params.utm_campaign || null
      }]
    });
    var endpoint = apiOrigin + '/api/product/checkout/' + encodeURIComponent(offer) + '/events/';
    // text/plain não dispara o preflight de CORS, e o sendBeacon sobrevive à saída da página.
    var blob = new Blob([body], { type: 'text/plain' });
    if (!(navigator.sendBeacon && navigator.sendBeacon(endpoint, blob))) {
      try {
        fetch(endpoint, { method: 'POST', body: body, keepalive: true, mode: 'no-cors' });
      } catch (e) { /* a contagem nunca quebra a página */ }
    }
  }

  function start() {
    decorateAll();
    countView();
  }

  window.caktoTracker = { decorate: decorate, params: params };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

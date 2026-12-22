/* global document, setTimeout */
// La cuenta regresiva de la página del evento (sprint 19a-2). Sin ella, la fecha escrita basta.
(function () {
  var el = document.querySelector('[data-cuenta]');
  if (!el) return;
  var at = Date.parse(el.getAttribute('data-cuenta') || '');
  if (!at) return;
  var out = el.querySelector('[data-cuenta-texto]');
  function tick() {
    var left = Math.max(0, at - Date.now());
    if (!left) {
      el.hidden = true;
      return;
    }
    var d = Math.floor(left / 86400000);
    var h = Math.floor((left % 86400000) / 3600000);
    var m = Math.floor((left % 3600000) / 60000);
    var s = Math.floor((left % 60000) / 1000);
    out.textContent =
      (d ? d + (d === 1 ? ' día, ' : ' días, ') : '') +
      String(h).padStart(2, '0') +
      ':' +
      String(m).padStart(2, '0') +
      ':' +
      String(s).padStart(2, '0');
    el.hidden = false;
    setTimeout(tick, 1000);
  }
  tick();
})();

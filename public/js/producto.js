/* global document */
// Ficha del producto: al elegir otra variante, el precio (y el tachado) cambian sin recargar. Sin esto todo funciona.
(function () {
  var form = document.querySelector('[data-producto]');
  var price = document.querySelector('[data-precio]');
  var was = document.querySelector('[data-anterior]');
  if (!form || !price) return;
  form.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || input.name !== 'variante') return;
    price.textContent = input.getAttribute('data-precio') || price.textContent;
    if (was) {
      var old = input.getAttribute('data-anterior') || '';
      was.textContent = old;
      was.hidden = !old;
    }
  });
})();

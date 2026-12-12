'use strict';
(function () {
  var data = JSON.parse(document.getElementById('store-data').textContent);
  var byId = {};
  data.items.forEach(function (it) { byId[it.id] = it; });
  var money = function (c) { return (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var sheet = document.getElementById('sheet');
  var form = document.getElementById('sheet-form');

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function field(label, input) { return el('label', { text: label }, [input]); }
  function sendWhatsApp(text) {
    window.open('https://wa.me/' + data.whatsapp + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }
  function openSheet(title, nodes, submitLabel, onSubmit) {
    form.replaceChildren(el('h2', { text: title }));
    nodes.forEach(function (n) { form.appendChild(n); });
    var err = el('p', { class: 'err', role: 'alert', hidden: '' });
    form.appendChild(err);
    form.appendChild(el('div', { class: 'actions' }, [
      el('button', { class: 'btn', type: 'submit', text: submitLabel }),
      el('button', { class: 'btn ghost', type: 'button', 'data-close': '', text: 'Voltar' }),
    ]));
    form.onsubmit = function (e) {
      e.preventDefault();
      var problem = onSubmit();
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      sheet.close();
    };
    form.querySelector('[data-close]').onclick = function () { sheet.close(); };
    sheet.showModal();
  }

  // ---------- Pedidos (delivery / retirada) ----------
  if (data.mode === 'pedidos') {
    var cart = {};
    var bar = document.querySelector('.cartbar');
    var count = function () { return Object.keys(cart).reduce(function (s, id) { return s + cart[id]; }, 0); };
    var subtotal = function () { return Object.keys(cart).reduce(function (s, id) { return s + cart[id] * byId[id].price; }, 0); };

    function refresh() {
      document.querySelectorAll('[data-qty]').forEach(function (q) {
        q.querySelector('output').textContent = cart[q.dataset.qty] || 0;
      });
      if (!bar) return;
      bar.hidden = count() === 0;
      bar.querySelector('[data-count]').textContent = count();
      bar.querySelector('[data-total]').textContent = money(subtotal());
    }
    document.addEventListener('click', function (e) {
      var q = e.target.closest('[data-qty]');
      if (!q) return;
      var id = q.dataset.qty;
      if (e.target.closest('[data-plus]')) cart[id] = (cart[id] || 0) + 1;
      if (e.target.closest('[data-minus]') && cart[id]) { cart[id] -= 1; if (!cart[id]) delete cart[id]; }
      refresh();
    });

    if (bar) bar.querySelector('[data-checkout]').addEventListener('click', function () {
      var fee = data.deliveryFee || 0;
      var sum = el('ul', { class: 'sum' });
      Object.keys(cart).forEach(function (id) {
        sum.appendChild(el('li', {}, [el('span', { text: cart[id] + 'x ' + byId[id].name }), el('span', { text: money(cart[id] * byId[id].price) })]));
      });
      var feeLine = el('li', {}, [el('span', { text: 'Taxa de entrega' }), el('span', { text: money(fee) })]);
      var totalLine = el('li', { class: 'total' }, [el('span', { text: 'Total' }), el('span', {})]);
      if (fee) sum.appendChild(feeLine);
      sum.appendChild(totalLine);

      var name = el('input', { required: '', maxlength: '60', autocomplete: 'name' });
      var entrega = el('input', { type: 'radio', name: 'tipo', value: 'Entrega', checked: '' });
      var retirada = el('input', { type: 'radio', name: 'tipo', value: 'Retirada' });
      var address = el('input', { maxlength: '160', autocomplete: 'street-address', placeholder: 'Rua, número, bairro' });
      var addressField = field('Endereço de entrega', address);
      var pay = el('select', {}, ['Pix', 'Cartão (na entrega)', 'Dinheiro'].map(function (p) { return el('option', { text: p }); }));
      var change = el('input', { maxlength: '20', inputmode: 'decimal', placeholder: 'Ex.: 100,00' });
      var changeField = field('Troco para quanto?', change);
      var notes = el('textarea', { rows: '2', maxlength: '200', placeholder: 'Ex.: sem cebola' });

      function update() {
        var isDelivery = entrega.checked;
        addressField.hidden = !isDelivery;
        changeField.hidden = pay.value !== 'Dinheiro';
        if (fee) feeLine.hidden = !isDelivery;
        totalLine.lastChild.textContent = money(subtotal() + (isDelivery ? fee : 0));
      }
      [entrega, retirada, pay].forEach(function (i) { i.addEventListener('change', update); });

      openSheet('Seu pedido', [
        sum,
        field('Seu nome', name),
        el('div', { class: 'seg' }, [el('label', {}, [entrega, document.createTextNode('Entrega')]), el('label', {}, [retirada, document.createTextNode('Retirada')])]),
        addressField,
        field('Forma de pagamento', pay),
        changeField,
        field('Observações', notes),
      ], 'Enviar pelo WhatsApp', function () {
        var isDelivery = entrega.checked;
        if (!name.value.trim()) return 'Informe seu nome.';
        if (isDelivery && !address.value.trim()) return 'Informe o endereço de entrega.';
        var lines = ['Olá, ' + data.name + '! Quero fazer um pedido:', ''];
        Object.keys(cart).forEach(function (id) { lines.push(cart[id] + 'x ' + byId[id].name + ' — ' + money(cart[id] * byId[id].price)); });
        lines.push('');
        if (isDelivery && fee) lines.push('Taxa de entrega: ' + money(fee));
        lines.push('Total: ' + money(subtotal() + (isDelivery ? fee : 0)), '');
        lines.push('Nome: ' + name.value.trim());
        lines.push(isDelivery ? 'Entrega: ' + address.value.trim() : 'Retirada no local');
        lines.push('Pagamento: ' + pay.value + (pay.value === 'Dinheiro' && change.value.trim() ? ' (troco para ' + change.value.trim() + ')' : ''));
        if (notes.value.trim()) lines.push('Obs.: ' + notes.value.trim());
        sendWhatsApp(lines.join('\n'));
      });
      update();
    });
  }

  // ---------- Agendamento ----------
  if (data.mode === 'agendamento') {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-book]');
      if (!b) return;
      var service = byId[b.dataset.book];
      var today = new Date();
      var iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      var date = el('input', { type: 'date', required: '', min: iso });
      var time = el('input', { type: 'time', required: '', step: '900' });
      var name = el('input', { required: '', maxlength: '60', autocomplete: 'name' });
      var notes = el('textarea', { rows: '2', maxlength: '200' });
      var info = el('p', { class: 'muted', text: service.name + ' · ' + money(service.price) + (service.duration ? ' · ' + service.duration + ' min' : '') });
      openSheet('Agendar horário', [info, field('Dia', date), field('Horário', time), field('Seu nome', name), field('Observações', notes)], 'Enviar pelo WhatsApp', function () {
        if (!date.value || !time.value) return 'Escolha o dia e o horário.';
        if (date.value < iso) return 'Escolha um dia a partir de hoje.';
        if (!name.value.trim()) return 'Informe seu nome.';
        var d = date.value.split('-');
        var lines = [
          'Olá, ' + data.name + '! Quero agendar um horário:', '',
          'Serviço: ' + service.name + ' (' + money(service.price) + ')',
          'Dia: ' + d[2] + '/' + d[1] + '/' + d[0],
          'Horário: ' + time.value,
          'Nome: ' + name.value.trim(),
        ];
        if (notes.value.trim()) lines.push('Obs.: ' + notes.value.trim());
        sendWhatsApp(lines.join('\n'));
      });
    });
  }
})();

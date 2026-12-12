'use strict';
const { KINDS, esc, formatPrice } = require('./util');

function layout({ title, body, description = '', bodyClass = '' }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
<meta name="theme-color" content="#ffffff">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@300;400;500;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/static/style.css">
</head>
<body class="${esc(bodyClass)}">
${body}
</body>
</html>`;
}

// Mensalidade do sistema para as empresas.
const PLAN_PRICE = 'R$ 79,90';

const brand = `<a class="brand" href="/"><img src="/assets/logo.jpg" alt="SystemCorp"></a>`;

// Mesmas abas do site de planos.
const tabs = `<nav class="wrap"><div class="tabs" aria-label="Seções do site"><a href="/">Sites</a><a href="/sistema" aria-current="page">Sistema para empresas</a></div></nav>`;

function topbar(user) {
  const right = user
    ? `<a class="btn sm ghost" href="/painel">Meu painel</a>`
    : `<a class="link" href="/entrar">Entrar</a><a class="btn sm" href="/cadastro">Criar conta</a>`;
  return `<header class="wrap top">${brand}<nav>${right}</nav></header>`;
}

function landing({ user }) {
  const kinds = ['Barbearias', 'Hamburguerias', 'Pizzarias', 'Lanchonetes', 'Restaurantes', 'Salões'];
  return layout({
    title: 'SystemCorp — A página da sua empresa',
    description: 'Crie a página da sua empresa com cardápio, serviços, preços e contato. Receba pedidos e agendamentos pelo WhatsApp.',
    body: `${topbar(user)}
${tabs}
<main class="wrap">
  <section class="intro">
    <h1>A página da sua empresa, <b>pronta em minutos.</b></h1>
    <p class="lead">Cadastre sua empresa, coloque fotos, preços e contatos. Seus clientes fazem pedidos e agendamentos direto no seu WhatsApp.</p>
    <div class="row"><a class="btn" href="/cadastro">Criar minha página</a><a class="btn ghost" href="#plano">Ver preço</a></div>
    <ul class="chips">${kinds.map((k) => `<li>${k}</li>`).join('')}</ul>
  </section>
  <section class="features">
    <article><h3>Delivery</h3><p>Cardápio com fotos e preços. O cliente monta o pedido e envia pelo WhatsApp com endereço e forma de pagamento.</p></article>
    <article><h3>Agendamento</h3><p>Lista de serviços com preço e duração. O cliente escolhe dia e horário e manda o pedido de agendamento.</p></article>
    <article><h3>Endereço próprio</h3><p>Cada empresa ganha um endereço com o próprio nome, para divulgar no Instagram e no WhatsApp.</p></article>
  </section>
  <section class="pricing" id="plano">
    <div class="price-card">
      <p class="tag">Plano mensal</p>
      <p class="amount">${PLAN_PRICE}<span>por mês</span></p>
      <ul>
        <li>Página da empresa com endereço próprio</li>
        <li>Cardápio ou serviços com fotos e preços</li>
        <li>Pedidos e agendamentos direto no seu WhatsApp</li>
        <li>Painel para editar tudo quando quiser</li>
      </ul>
      <a class="btn" href="/cadastro">Criar minha página</a>
    </div>
  </section>
</main>
<footer class="wrap foot">© ${new Date().getFullYear()} SystemCorp</footer>`,
  });
}

function authPage({ mode, error = '', values = {} }) {
  const isSignup = mode === 'cadastro';
  const kindOptions = Object.entries(KINDS)
    .map(([k, v]) => `<option value="${k}"${values.kind === k ? ' selected' : ''}>${esc(v.label)}</option>`)
    .join('');
  const fields = isSignup
    ? `<label>Nome da empresa<input name="name" required maxlength="80" value="${esc(values.name)}" autocomplete="organization"></label>
       <label>Tipo de empresa<select name="kind" required>${kindOptions}</select></label>`
    : '';
  return layout({
    title: isSignup ? 'Criar conta — SystemCorp' : 'Entrar — SystemCorp',
    body: `${topbar(null)}
<main class="wrap narrow">
  <h1 class="h2">${isSignup ? 'Crie a página da <b>sua empresa</b>' : 'Entrar no <b>painel</b>'}</h1>
  <form class="card form" method="post" action="/${mode}">
    ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
    ${fields}
    <label>E-mail<input name="email" type="email" required maxlength="160" value="${esc(values.email)}" autocomplete="email"></label>
    <label>Senha<input name="password" type="password" required minlength="${isSignup ? 8 : 1}" maxlength="200" autocomplete="${isSignup ? 'new-password' : 'current-password'}">${isSignup ? '<small>Pelo menos 8 caracteres.</small>' : ''}</label>
    <button class="btn" type="submit">${isSignup ? 'Criar conta' : 'Entrar'}</button>
    <p class="muted">${isSignup ? 'Já tem conta? <a href="/entrar">Entrar</a>' : 'Ainda não tem conta? <a href="/cadastro">Criar conta</a>'}</p>
  </form>
</main>`,
  });
}

function itemForm({ item = {}, biz, categories, action, submit }) {
  const isBooking = biz.mode === 'agendamento';
  return `<form class="form" method="post" action="${action}" enctype="multipart/form-data">
    <div class="two">
      <label>Nome<input name="name" required maxlength="80" value="${esc(item.name)}"></label>
      <label>Preço (R$)<input name="price" required inputmode="decimal" placeholder="25,90" value="${item.price_cents != null ? esc((item.price_cents / 100).toFixed(2).replace('.', ',')) : ''}"></label>
    </div>
    <div class="two">
      <label>Categoria<input name="category" maxlength="40" list="cats" placeholder="${isBooking ? 'Ex.: Cabelo' : 'Ex.: Lanches'}" value="${esc(item.category)}"></label>
      ${isBooking ? `<label>Duração (minutos)<input name="duration" type="number" min="5" max="600" step="5" value="${esc(item.duration_min ?? '')}"></label>` : '<span></span>'}
    </div>
    <label>Descrição<textarea name="description" maxlength="300" rows="2">${esc(item.description)}</textarea></label>
    <div class="two">
      <label>Foto<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label class="check"><input name="active" type="checkbox" value="1"${item.active === 0 ? '' : ' checked'}> Mostrar na página</label>
    </div>
    ${item.photo ? '<label class="check"><input name="remove_photo" type="checkbox" value="1"> Remover foto atual</label>' : ''}
    <button class="btn sm" type="submit">${submit}</button>
  </form>`;
}

function panel({ user, biz, items, pageUrl, pathUrl, error = '', ok = '' }) {
  const isBooking = biz.mode === 'agendamento';
  const noun = isBooking ? 'Serviços' : 'Cardápio';
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))];
  const kindOptions = Object.entries(KINDS)
    .map(([k, v]) => `<option value="${k}"${biz.kind === k ? ' selected' : ''}>${esc(v.label)}</option>`)
    .join('');
  const itemsHtml = items.length
    ? items.map((it) => `<li class="item${it.active ? '' : ' off'}">
        ${it.photo ? `<img src="/uploads/${esc(it.photo)}" alt="" loading="lazy">` : '<span class="ph" aria-hidden="true"></span>'}
        <div class="meta"><b>${esc(it.name)}</b><span>${esc(it.category || 'Sem categoria')} · ${formatPrice(it.price_cents)}${it.duration_min ? ` · ${it.duration_min} min` : ''}${it.active ? '' : ' · oculto'}</span></div>
        <details><summary>Editar</summary>
          ${itemForm({ item: it, biz, categories, action: `/painel/itens/${it.id}`, submit: 'Salvar item' })}
          <form method="post" action="/painel/itens/${it.id}/excluir" onsubmit="return confirm('Excluir este item?')"><button class="btn sm danger" type="submit">Excluir item</button></form>
        </details>
      </li>`).join('')
    : `<li class="empty">Nenhum item ainda. Adicione o primeiro abaixo.</li>`;

  return layout({
    title: `Painel — ${biz.name}`,
    bodyClass: 'panel',
    body: `<header class="wrap top">${brand}<nav><a class="btn sm ghost" href="${esc(pageUrl)}" target="_blank" rel="noopener">Ver minha página</a><form method="post" action="/sair"><button class="link" type="submit">Sair</button></form></nav></header>
<main class="wrap">
  <h1 class="h2">Olá, <b>${esc(biz.name)}</b></h1>
  ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
  ${ok ? `<p class="ok" role="status">${esc(ok)}</p>` : ''}

  <section class="card">
    <h2 class="h3">Sua página</h2>
    <p class="url"><a href="${esc(pageUrl)}" target="_blank" rel="noopener">${esc(pageUrl.replace(/^https?:\/\//, ''))}</a></p>
    <p class="muted">Enquanto o domínio não estiver configurado, ela também abre em <a href="${esc(pathUrl)}" target="_blank" rel="noopener">${esc(pathUrl)}</a>.</p>
    <form class="form inline" method="post" action="/painel/endereco">
      <label>Nome no endereço<input name="slug" required minlength="3" maxlength="40" pattern="[a-z0-9-]+" value="${esc(biz.slug)}"><small>Só letras minúsculas, números e hífen.</small></label>
      <button class="btn sm ghost" type="submit">Trocar endereço</button>
    </form>
  </section>

  <section class="card">
    <h2 class="h3">Perfil da empresa</h2>
    <form class="form" method="post" action="/painel/perfil" enctype="multipart/form-data">
      <div class="two">
        <label>Nome da empresa<input name="name" required maxlength="80" value="${esc(biz.name)}"></label>
        <label>Tipo<select name="kind">${kindOptions}</select></label>
      </div>
      <label>Atendimento<select name="mode">
        <option value="pedidos"${!isBooking ? ' selected' : ''}>Pedidos (delivery e retirada)</option>
        <option value="agendamento"${isBooking ? ' selected' : ''}>Agendamento de horário</option>
      </select></label>
      <label>Sobre a empresa<textarea name="description" maxlength="500" rows="3">${esc(biz.description)}</textarea></label>
      <div class="two">
        <label>WhatsApp<input name="whatsapp" inputmode="tel" maxlength="20" placeholder="(35) 99999-9999" value="${esc(biz.whatsapp)}"><small>Pedidos e agendamentos chegam neste número.</small></label>
        <label>Telefone<input name="phone" inputmode="tel" maxlength="20" value="${esc(biz.phone)}"></label>
      </div>
      <div class="two">
        <label>Instagram<input name="instagram" maxlength="40" placeholder="@suaempresa" value="${esc(biz.instagram)}"></label>
        <label>Taxa de entrega (R$)<input name="delivery_fee" inputmode="decimal" placeholder="Deixe vazio se não cobrar" value="${biz.delivery_fee_cents != null ? esc((biz.delivery_fee_cents / 100).toFixed(2).replace('.', ',')) : ''}"></label>
      </div>
      <label>Endereço<input name="address" maxlength="160" value="${esc(biz.address)}"></label>
      <label>Horário de funcionamento<textarea name="hours" maxlength="300" rows="2" placeholder="Ter a Dom, 18h às 23h">${esc(biz.hours)}</textarea></label>
      <div class="two">
        <label>Logo${biz.logo ? ` <img class="thumb" src="/uploads/${esc(biz.logo)}" alt="Logo atual">` : ''}<input name="logo" type="file" accept="image/jpeg,image/png,image/webp"></label>
        <label>Foto de capa${biz.cover ? ` <img class="thumb wide" src="/uploads/${esc(biz.cover)}" alt="Capa atual">` : ''}<input name="cover" type="file" accept="image/jpeg,image/png,image/webp"></label>
      </div>
      <p class="muted">Fotos em JPG, PNG ou WEBP, até 3 MB.</p>
      <button class="btn" type="submit">Salvar perfil</button>
    </form>
  </section>

  <section class="card">
    <h2 class="h3">${noun}</h2>
    <datalist id="cats">${categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <ul class="items">${itemsHtml}</ul>
    <h3 class="h4">Adicionar ${isBooking ? 'serviço' : 'item'}</h3>
    ${itemForm({ biz, categories, action: '/painel/itens', submit: isBooking ? 'Adicionar serviço' : 'Adicionar item' })}
  </section>
</main>`,
  });
}

function publicPage({ biz, items }) {
  const isBooking = biz.mode === 'agendamento';
  const groups = new Map();
  for (const it of items) {
    const key = it.category || (isBooking ? 'Serviços' : 'Cardápio');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const data = {
    name: biz.name,
    mode: biz.mode,
    whatsapp: biz.wa,
    deliveryFee: biz.delivery_fee_cents,
    items: items.map((i) => ({ id: i.id, name: i.name, price: i.price_cents, duration: i.duration_min })),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const contact = [
    biz.whatsapp && biz.wa ? `<a href="https://wa.me/${biz.wa}" target="_blank" rel="noopener">WhatsApp ${esc(biz.whatsapp)}</a>` : '',
    biz.phone ? `<a href="tel:${esc(biz.phone.replace(/[^\d+]/g, ''))}">${esc(biz.phone)}</a>` : '',
    biz.instagram ? `<a href="https://instagram.com/${esc(biz.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">${esc(biz.instagram.startsWith('@') ? biz.instagram : '@' + biz.instagram)}</a>` : '',
  ].filter(Boolean).join('');

  const sections = [...groups].map(([cat, list]) => `<section class="cat"><h2 class="h3">${esc(cat)}</h2><ul class="menu">${list.map((it) => `
    <li class="dish" data-id="${it.id}">
      ${it.photo ? `<img src="/uploads/${esc(it.photo)}" alt="${esc(it.name)}" loading="lazy">` : ''}
      <div class="info"><h3>${esc(it.name)}</h3>${it.description ? `<p>${esc(it.description)}</p>` : ''}
        <span class="price">${formatPrice(it.price_cents)}${it.duration_min ? `<small> · ${it.duration_min} min</small>` : ''}</span></div>
      ${biz.wa ? (isBooking
        ? `<button class="btn sm" type="button" data-book="${it.id}">Agendar</button>`
        : `<div class="qty" data-qty="${it.id}"><button type="button" data-minus aria-label="Tirar um ${esc(it.name)}">−</button><output>0</output><button type="button" data-plus aria-label="Adicionar um ${esc(it.name)}">+</button></div>`) : ''}
    </li>`).join('')}</ul></section>`).join('');

  const kindLabel = KINDS[biz.kind]?.label || '';
  return layout({
    title: `${biz.name}${kindLabel ? ' — ' + kindLabel : ''}`,
    description: biz.description || `${biz.name}: ${isBooking ? 'serviços e agendamento' : 'cardápio e pedidos'} pelo WhatsApp.`,
    bodyClass: 'store',
    body: `<header class="hero"${biz.cover ? ` style="--cover:url('/uploads/${esc(biz.cover)}')"` : ''}>
  <div class="wrap">
    ${biz.logo ? `<img class="logo" src="/uploads/${esc(biz.logo)}" alt="Logo ${esc(biz.name)}">` : ''}
    <h1>${esc(biz.name)}</h1>
    ${kindLabel ? `<p class="kind">${esc(kindLabel)}</p>` : ''}
  </div>
</header>
<main class="wrap">
  <div class="about">
    ${biz.description ? `<p>${esc(biz.description)}</p>` : ''}
    <dl>
      ${biz.address ? `<div><dt>Endereço</dt><dd>${esc(biz.address)}</dd></div>` : ''}
      ${biz.hours ? `<div><dt>Horário</dt><dd>${esc(biz.hours).replace(/\n/g, '<br>')}</dd></div>` : ''}
    </dl>
    ${contact ? `<p class="contact">${contact}</p>` : ''}
  </div>
  ${items.length ? sections : `<p class="muted empty">Em breve, ${isBooking ? 'nossos serviços' : 'nosso cardápio'} por aqui.</p>`}
  ${!biz.wa && items.length ? '<p class="muted">Para pedir, entre em contato pelos canais acima.</p>' : ''}
</main>
${biz.wa && !isBooking ? `<div class="cartbar" hidden><span><b data-count>0</b> itens · <b data-total>R$ 0,00</b></span><button class="btn" type="button" data-checkout>Fazer pedido</button></div>` : ''}
<dialog class="sheet" id="sheet"><form method="dialog" id="sheet-form"></form></dialog>
<footer class="wrap foot">Página criada com <a href="${esc(biz.homeUrl)}">SystemCorp</a></footer>
<script type="application/json" id="store-data">${json}</script>
<script src="/static/store.js" defer></script>`,
  });
}

function notFound({ homeUrl }) {
  return layout({
    title: 'Página não encontrada',
    body: `<main class="wrap narrow center"><h1 class="h2">Página <b>não encontrada</b></h1><p class="muted">Confira o endereço digitado.</p><a class="btn" href="${esc(homeUrl)}">Ir para a SystemCorp</a></main>`,
  });
}

module.exports = { landing, authPage, panel, publicPage, notFound };

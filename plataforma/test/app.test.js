'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');
const { slugify, validSlug, parsePrice, waDigits, imageExt } = require('../lib/util');

const DOMAIN = 'plataforma.test';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

test('utilitários', () => {
  assert.equal(slugify('Monstro Burguer!'), 'monstroburguer');
  assert.equal(slugify('Barbearia do Zé'), 'barbeariadoze');
  assert.equal(validSlug('monstroburguer'), true);
  assert.equal(validSlug('www'), false);
  assert.equal(validSlug('ab'), false);
  assert.equal(validSlug('-abc'), false);
  assert.equal(parsePrice('25,90'), 2590);
  assert.equal(parsePrice('R$ 1.234,50'), 123450);
  assert.equal(parsePrice('10'), 1000);
  assert.equal(parsePrice('abc'), null);
  assert.equal(waDigits('(35) 99218-5770'), '5535992185770');
  assert.equal(waDigits('123'), '');
  assert.equal(imageExt(PNG), 'png');
  assert.equal(imageExt(Buffer.from('not an image at all')), null);
});

function start() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scplat-'));
  const app = createApp({ baseDomain: DOMAIN, dataDir });
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, dataDir }));
  });
}

// Faz uma requisição com Host escolhido (para testar subdomínios) e cookie opcional.
function request(port, { method = 'GET', host = DOMAIN, path: p = '/', cookie, body, type, headers = {} }) {
  return new Promise((resolve, reject) => {
    const h = { host, ...headers };
    if (cookie) h.cookie = cookie;
    if (body) { h['content-type'] = type; h['content-length'] = Buffer.byteLength(body); }
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const form = (obj) => ({ body: new URLSearchParams(obj).toString(), type: 'application/x-www-form-urlencoded' });
async function multipart(fields, files = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  for (const [k, buf] of Object.entries(files)) fd.append(k, new Blob([buf]), 'foto.png');
  const r = new Request('http://x/', { method: 'POST', body: fd });
  return { body: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') };
}
const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];

async function signup(port, name, kind, email) {
  const res = await request(port, { method: 'POST', path: '/cadastro', ...form({ name, kind, email, password: 'senha-segura-123' }) });
  assert.equal(res.status, 303);
  assert.equal(res.headers.location, '/painel?novo=1');
  return cookieOf(res);
}

test('fluxo completo: cadastro, perfil, itens e página pública', async (t) => {
  const { server, port, dataDir } = await start();
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

  const home = await request(port, {});
  assert.equal(home.status, 200);
  assert.match(home.text, /Sua empresa está pronta/, 'aba Sites: site de planos');
  assert.match(home.text, /id="sistema"/, 'mesma página: perfil no sistema');
  assert.match(home.text, /R\$ 79,90/);
  assert.match(home.text, /data-sistema-cta href="\/cadastro"/);
  assert.match(home.text, /data-sistema-login href="\/entrar">/);
  assert.doesNotMatch(home.text, /wa\.me[^"]*no%20sistema/);
  assert.equal((await request(port, { path: '/assets/logo.jpg' })).status, 200);
  assert.equal((await request(port, { path: '/amostras/capas/organic.jpg' })).status, 200);
  assert.match(home.text, /id="amostras"/);
  assert.equal((await request(port, { path: '/sistema' })).headers.location, '/#sistema');
  assert.equal((await request(port, { path: '/painel' })).headers.location, '/entrar');

  const cookie = await signup(port, 'Monstro Burguer', 'hamburgueria', 'dono@monstro.test');
  let panel = await request(port, { path: '/painel?novo=1', cookie });
  assert.equal(panel.status, 200);
  assert.match(panel.text, /monstroburguer\.plataforma\.test/);

  // Mesmo nome gera outro endereço.
  const cookie2 = await signup(port, 'Monstro Burguer', 'barbearia', 'outro@monstro.test');
  assert.match((await request(port, { path: '/painel', cookie: cookie2 })).text, /monstroburguer2\.plataforma\.test/);

  // Perfil com logo e WhatsApp.
  let res = await request(port, { method: 'POST', path: '/painel/perfil', cookie, ...(await multipart({
    name: 'Monstro Burguer', kind: 'hamburgueria', mode: 'pedidos', description: 'Os melhores <b>lanches</b>',
    whatsapp: '(35) 99999-0000', delivery_fee: '5,00', hours: 'Ter a Dom', address: 'Rua A, 10',
  }, { logo: PNG })) });
  assert.equal(res.status, 303);

  // Item com foto; outro com foto inválida é recusado.
  res = await request(port, { method: 'POST', path: '/painel/itens', cookie, ...(await multipart({ name: 'X-Monstro', price: '32,90', category: 'Lanches', active: '1' }, { photo: PNG })) });
  assert.equal(res.status, 303);
  res = await request(port, { method: 'POST', path: '/painel/itens', cookie, ...(await multipart({ name: 'Batata', price: '15', active: '1' }, { photo: Buffer.from('isto não é uma imagem') })) });
  assert.equal(res.status, 400);
  assert.match(res.text, /JPG, PNG ou WEBP/);
  res = await request(port, { method: 'POST', path: '/painel/itens', cookie, ...(await multipart({ name: 'Sem preço', price: 'abc' })) });
  assert.equal(res.status, 400);

  // Página pública pelo subdomínio e pelo caminho /e/.
  const page = await request(port, { host: `monstroburguer.${DOMAIN}` });
  assert.equal(page.status, 200);
  assert.match(page.text, /X-Monstro/);
  assert.match(page.text, /R\$\s?32,90/);
  assert.match(page.text, /5535999990000/);
  assert.match(page.text, /Os melhores &lt;b&gt;lanches&lt;\/b&gt;/, 'texto do dono é escapado');
  assert.doesNotMatch(page.text, /Batata/);
  assert.equal((await request(port, { path: '/e/monstroburguer' })).status, 200);
  assert.equal((await request(port, { host: `naoexiste.${DOMAIN}` })).status, 404);

  // A foto enviada é servida.
  const photo = page.text.match(/\/uploads\/([a-f0-9]{24}\.png)/)[1];
  assert.equal((await request(port, { path: `/uploads/${photo}` })).status, 200);

  // Outra conta não consegue editar nem excluir o item.
  const itemId = panel = (await request(port, { path: '/painel', cookie })).text.match(/\/painel\/itens\/(\d+)\/excluir/)[1];
  res = await request(port, { method: 'POST', path: `/painel/itens/${itemId}/excluir`, cookie: cookie2 });
  assert.equal(res.status, 404);
  res = await request(port, { method: 'POST', path: `/painel/itens/${itemId}`, cookie: cookie2, ...(await multipart({ name: 'Hack', price: '1' })) });
  assert.equal(res.status, 404);

  // Editar e ocultar o item.
  res = await request(port, { method: 'POST', path: `/painel/itens/${itemId}`, cookie, ...(await multipart({ name: 'X-Monstro Duplo', price: '39,90', category: 'Lanches' })) });
  assert.equal(res.status, 303);
  const hidden = await request(port, { host: `monstroburguer.${DOMAIN}` });
  assert.doesNotMatch(hidden.text, /X-Monstro Duplo/);

  // Trocar endereço: reservado e em uso são recusados.
  assert.equal((await request(port, { method: 'POST', path: '/painel/endereco', cookie, ...form({ slug: 'www' }) })).status, 400);
  assert.equal((await request(port, { method: 'POST', path: '/painel/endereco', cookie, ...form({ slug: 'monstroburguer2' }) })).status, 409);
  assert.equal((await request(port, { method: 'POST', path: '/painel/endereco', cookie, ...form({ slug: 'monstro-burguer' }) })).status, 303);
  assert.equal((await request(port, { host: `monstro-burguer.${DOMAIN}` })).status, 200);

  // Verificação de certificado HTTPS só aprova endereços existentes.
  assert.equal((await request(port, { path: `/_tls-check?domain=monstro-burguer.${DOMAIN}` })).status, 200);
  assert.equal((await request(port, { path: `/_tls-check?domain=www.${DOMAIN}` })).status, 200);
  assert.equal((await request(port, { path: `/_tls-check?domain=naoexiste.${DOMAIN}` })).status, 404);
  assert.equal((await request(port, { path: '/_tls-check?domain=exemplo.com' })).status, 404);

  // Formulário vindo de outro site é bloqueado.
  res = await request(port, { method: 'POST', path: '/painel/endereco', cookie, headers: { origin: 'https://site-malicioso.test' }, ...form({ slug: 'roubado' }) });
  assert.equal(res.status, 403);

  // Login e logout.
  assert.equal((await request(port, { method: 'POST', path: '/entrar', ...form({ email: 'dono@monstro.test', password: 'errada' }) })).status, 401);
  res = await request(port, { method: 'POST', path: '/entrar', ...form({ email: 'DONO@monstro.test', password: 'senha-segura-123' }) });
  assert.equal(res.status, 303);
  const fresh = cookieOf(res);
  await request(port, { method: 'POST', path: '/sair', cookie: fresh });
  assert.equal((await request(port, { path: '/painel', cookie: fresh })).headers.location, '/entrar');
});

test('cadastro valida os campos', async (t) => {
  const { server, port, dataDir } = await start();
  t.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const bad = async (fields) => (await request(port, { method: 'POST', path: '/cadastro', ...form(fields) })).status;
  assert.equal(await bad({ name: '', kind: 'pizzaria', email: 'a@b.co', password: '12345678' }), 400);
  assert.equal(await bad({ name: 'X', kind: 'nada', email: 'a@b.co', password: '12345678' }), 400);
  assert.equal(await bad({ name: 'X', kind: 'pizzaria', email: 'nao-e-email', password: '12345678' }), 400);
  assert.equal(await bad({ name: 'X', kind: 'pizzaria', email: 'a@b.co', password: 'curta' }), 400);
  await signup(port, 'Pizza Boa', 'pizzaria', 'a@b.co');
  assert.equal(await bad({ name: 'Outra', kind: 'pizzaria', email: 'a@b.co', password: '12345678' }), 409);
});

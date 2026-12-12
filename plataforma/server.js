'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { openDb } = require('./lib/db');
const auth = require('./lib/auth');
const views = require('./lib/views');
const { KINDS, slugify, validSlug, parsePrice, waDigits, imageExt, clip } = require('./lib/util');

function createApp(config = {}) {
  const cfg = {
    baseDomain: (config.baseDomain ?? process.env.BASE_DOMAIN ?? 'localhost').toLowerCase(),
    publicProto: config.publicProto ?? process.env.PUBLIC_PROTO ?? 'http',
    publicPort: config.publicPort ?? process.env.PUBLIC_PORT ?? '',
    dataDir: config.dataDir ?? process.env.DATA_DIR ?? path.join(__dirname, 'data'),
    trustProxy: config.trustProxy ?? process.env.TRUST_PROXY === '1',
    // Pasta do site de planos da SystemCorp (index.html e assets/), servido na página inicial.
    siteDir: config.siteDir ?? process.env.SITE_DIR ?? path.join(__dirname, '..'),
  };
  const uploadsDir = path.join(cfg.dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const db = config.db ?? openDb(path.join(cfg.dataDir, 'systemcorp.db'));

  const portSuffix = cfg.publicPort ? `:${cfg.publicPort}` : '';
  const homeUrl = `${cfg.publicProto}://${cfg.baseDomain}${portSuffix}`;
  const pageUrl = (slug) => `${cfg.publicProto}://${slug}.${cfg.baseDomain}${portSuffix}`;
  const pathUrl = (slug) => `${homeUrl}/e/${slug}`;

  const app = express();
  app.disable('x-powered-by');
  if (cfg.trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set('X-Frame-Options', 'DENY');
    next();
  });
  app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
  app.use('/assets', express.static(path.join(cfg.siteDir, 'assets'), { maxAge: '1h' }));
  app.use('/amostras', express.static(path.join(cfg.siteDir, 'amostras'), { maxAge: '1h' }));
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', fallthrough: false }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Formulários só são aceitos vindos do próprio site (proteção contra CSRF).
  app.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    const origin = req.get('origin');
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch { /* inválido */ }
      if (host !== req.get('host')) return res.status(403).send('Origem não permitida.');
    }
    next();
  });

  // Sessão do dono da empresa.
  app.use((req, res, next) => {
    req.token = auth.readCookie(req, auth.COOKIE);
    req.user = auth.sessionUser(db, req.token);
    next();
  });

  // Subdomínio da empresa: nome.dominio -> página pública.
  app.use((req, res, next) => {
    const host = req.hostname.toLowerCase();
    if (host === cfg.baseDomain || host === `www.${cfg.baseDomain}`) return next();
    if (!host.endsWith(`.${cfg.baseDomain}`)) return next();
    const sub = host.slice(0, -(cfg.baseDomain.length + 1));
    if (sub.includes('.')) return res.status(404).send(views.notFound({ homeUrl }));
    if (req.method !== 'GET' || req.path !== '/') return res.redirect(pageUrl(sub));
    return renderStore(sub, res);
  });

  function renderStore(slug, res) {
    const biz = db.prepare('SELECT * FROM businesses WHERE slug = ?').get(slug);
    if (!biz) return res.status(404).send(views.notFound({ homeUrl }));
    const items = db.prepare(`SELECT * FROM items WHERE business_id = ? AND active = 1 ORDER BY (SELECT MIN(i2.id) FROM items i2 WHERE i2.business_id = items.business_id AND i2.category = items.category), id`).all(biz.id);
    res.send(views.publicPage({ biz: { ...biz, wa: waDigits(biz.whatsapp), homeUrl }, items }));
  }

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024, files: 2, fields: 30 },
  });
  // Roda o multer e transforma erro de arquivo em mensagem para o painel.
  const withFiles = (fields) => (req, res, next) => {
    upload.fields(fields)(req, res, (err) => {
      if (!err) return next();
      req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'A foto é maior que 3 MB.' : 'Não foi possível enviar a foto.';
      req.body = req.body || {};
      next();
    });
  };

  function saveImage(file) {
    const ext = imageExt(file.buffer);
    if (!ext) throw new UserError('Envie fotos em JPG, PNG ou WEBP.');
    const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, name), file.buffer);
    return name;
  }
  function removeImage(name) {
    if (name && /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(name)) fs.rm(path.join(uploadsDir, name), { force: true }, () => {});
  }

  function setSessionCookie(req, res, session) {
    res.cookie(auth.COOKIE, session.token, {
      httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', expires: new Date(session.expires),
    });
  }

  // Limite simples de tentativas de login/cadastro por IP.
  const attempts = new Map();
  function tooMany(req) {
    const now = Date.now();
    const rec = attempts.get(req.ip) || { n: 0, reset: now + 15 * 60e3 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 15 * 60e3; }
    rec.n += 1;
    attempts.set(req.ip, rec);
    return rec.n > 20;
  }

  function uniqueSlug(name) {
    let base = slugify(name);
    if (base.length < 3) base = (base + 'empresa').slice(0, 40);
    if (!validSlug(base)) base = (base + 'loja').slice(0, 40);
    let slug = base;
    for (let n = 2; db.prepare('SELECT 1 FROM businesses WHERE slug = ?').get(slug) || !validSlug(slug); n++) {
      slug = `${base.slice(0, 40 - String(n).length)}${n}`;
    }
    return slug;
  }

  const requireUser = (req, res, next) => (req.user ? next() : res.redirect('/entrar'));
  const ownBusiness = (req) => db.prepare('SELECT * FROM businesses WHERE user_id = ?').get(req.user.id);

  function renderPanel(req, res, { error = '', ok = '', status = 200 } = {}) {
    const biz = ownBusiness(req);
    const items = db.prepare(`SELECT * FROM items WHERE business_id = ? ORDER BY (SELECT MIN(i2.id) FROM items i2 WHERE i2.business_id = items.business_id AND i2.category = items.category), id`).all(biz.id);
    res.status(status).send(views.panel({ user: req.user, biz, items, pageUrl: pageUrl(biz.slug), pathUrl: pathUrl(biz.slug), error, ok }));
  }

  // Usado pelo Caddy (on_demand_tls) para só emitir certificado HTTPS para endereços que existem.
  app.get('/_tls-check', (req, res) => {
    const domain = String(req.query.domain || '').toLowerCase();
    if (domain === cfg.baseDomain || domain === `www.${cfg.baseDomain}`) return res.sendStatus(200);
    const sub = domain.endsWith(`.${cfg.baseDomain}`) ? domain.slice(0, -(cfg.baseDomain.length + 1)) : '';
    const exists = sub && !sub.includes('.') && db.prepare('SELECT 1 FROM businesses WHERE slug = ?').get(sub);
    res.sendStatus(exists ? 200 : 404);
  });

  // ---------- Páginas do site principal ----------
  // Uma página só: planos de site próprio (Opção 1) e o perfil no sistema (Opção 2).
  // No GitHub Pages o botão do sistema vai para o WhatsApp; aqui ele vira cadastro/login.
  app.get('/', (req, res) => {
    let html = fs.readFileSync(path.join(cfg.siteDir, 'index.html'), 'utf8');
    html = html
      .replace(/<a class="btn" data-sistema-cta href="[^"]*"[^>]*>[^<]*<\/a>/,
        req.user ? '<a class="btn" data-sistema-cta href="/painel">Abrir meu painel</a>'
          : '<a class="btn" data-sistema-cta href="/cadastro">Criar meu perfil</a>')
      .replace(/<a class="login" data-sistema-login href="[^"]*" hidden>/,
        req.user ? '<a class="login" data-sistema-login href="/painel" hidden>' : '<a class="login" data-sistema-login href="/entrar">');
    res.type('html').send(html);
  });
  app.get(['/sistema', '/sistema/'], (req, res) => res.redirect(301, '/#sistema'));
  app.get('/e/:slug', (req, res) => renderStore(String(req.params.slug).toLowerCase(), res));

  app.get('/cadastro', (req, res) => (req.user ? res.redirect('/painel') : res.send(views.authPage({ mode: 'cadastro' }))));
  app.post('/cadastro', (req, res) => {
    const values = { name: clip(req.body.name, 80), kind: req.body.kind, email: clip(req.body.email, 160).toLowerCase() };
    const password = String(req.body.password || '');
    const fail = (error, status = 400) => res.status(status).send(views.authPage({ mode: 'cadastro', error, values }));
    if (tooMany(req)) return fail('Muitas tentativas. Aguarde alguns minutos.', 429);
    if (!values.name) return fail('Informe o nome da empresa.');
    if (!KINDS[values.kind]) return fail('Escolha o tipo de empresa.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) return fail('Informe um e-mail válido.');
    if (password.length < 8 || password.length > 200) return fail('A senha precisa ter pelo menos 8 caracteres.');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(values.email)) return fail('Já existe uma conta com este e-mail.', 409);

    db.exec('BEGIN');
    try {
      const user = db.prepare('INSERT INTO users (email, pass_hash) VALUES (?, ?)').run(values.email, auth.hashPassword(password));
      db.prepare('INSERT INTO businesses (user_id, slug, name, kind, mode) VALUES (?, ?, ?, ?, ?)')
        .run(user.lastInsertRowid, uniqueSlug(values.name), values.name, values.kind, KINDS[values.kind].mode);
      db.exec('COMMIT');
      setSessionCookie(req, res, auth.createSession(db, Number(user.lastInsertRowid)));
      res.redirect(303, '/painel?novo=1');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  app.get('/entrar', (req, res) => (req.user ? res.redirect('/painel') : res.send(views.authPage({ mode: 'entrar' }))));
  app.post('/entrar', (req, res) => {
    const email = clip(req.body.email, 160).toLowerCase();
    const password = String(req.body.password || '').slice(0, 200);
    const fail = (error, status = 401) => res.status(status).send(views.authPage({ mode: 'entrar', error, values: { email } }));
    if (tooMany(req)) return fail('Muitas tentativas. Aguarde alguns minutos.', 429);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !auth.verifyPassword(password, user.pass_hash)) return fail('E-mail ou senha incorretos.');
    setSessionCookie(req, res, auth.createSession(db, user.id));
    res.redirect(303, '/painel');
  });

  app.post('/sair', (req, res) => {
    auth.destroySession(db, req.token);
    res.clearCookie(auth.COOKIE, { path: '/' });
    res.redirect(303, '/#sistema');
  });

  // ---------- Painel ----------
  app.get('/painel', requireUser, (req, res) => {
    const msgs = { novo: 'Conta criada! Complete o perfil e adicione seus itens.', salvo: 'Alterações salvas.' };
    renderPanel(req, res, { ok: msgs[Object.keys(req.query).find((k) => msgs[k])] || '' });
  });

  app.post('/painel/perfil', requireUser, withFiles([{ name: 'logo', maxCount: 1 }, { name: 'cover', maxCount: 1 }]), (req, res) => {
    if (req.uploadError) return renderPanel(req, res, { error: req.uploadError, status: 400 });
    const biz = ownBusiness(req);
    const b = req.body;
    const name = clip(b.name, 80);
    if (!name) return renderPanel(req, res, { error: 'Informe o nome da empresa.', status: 400 });
    const kind = KINDS[b.kind] ? b.kind : biz.kind;
    const mode = b.mode === 'agendamento' ? 'agendamento' : 'pedidos';
    const whatsapp = clip(b.whatsapp, 20);
    if (whatsapp && !waDigits(whatsapp)) return renderPanel(req, res, { error: 'WhatsApp inválido. Use DDD + número, por exemplo (35) 99999-9999.', status: 400 });
    const feeRaw = clip(b.delivery_fee, 20);
    const fee = feeRaw ? parsePrice(feeRaw) : null;
    if (feeRaw && fee == null) return renderPanel(req, res, { error: 'Taxa de entrega inválida.', status: 400 });

    let logo = biz.logo;
    let cover = biz.cover;
    const created = [];
    try {
      if (req.files?.logo?.[0]) { logo = saveImage(req.files.logo[0]); created.push(logo); }
      if (req.files?.cover?.[0]) { cover = saveImage(req.files.cover[0]); created.push(cover); }
    } catch (e) {
      created.forEach(removeImage);
      if (e instanceof UserError) return renderPanel(req, res, { error: e.message, status: 400 });
      throw e;
    }
    db.prepare(`UPDATE businesses SET name=?, kind=?, mode=?, description=?, whatsapp=?, phone=?, instagram=?, address=?, hours=?,
      delivery_fee_cents=?, logo=?, cover=?, updated_at=datetime('now') WHERE id=?`)
      .run(name, kind, mode, clip(b.description, 500), whatsapp, clip(b.phone, 20), clip(b.instagram, 40),
        clip(b.address, 160), clip(b.hours, 300), fee, logo, cover, biz.id);
    if (logo !== biz.logo) removeImage(biz.logo);
    if (cover !== biz.cover) removeImage(biz.cover);
    res.redirect(303, '/painel?salvo=1');
  });

  app.post('/painel/endereco', requireUser, (req, res) => {
    const biz = ownBusiness(req);
    const slug = clip(req.body.slug, 40).toLowerCase();
    if (slug === biz.slug) return res.redirect(303, '/painel');
    if (!validSlug(slug)) return renderPanel(req, res, { error: 'Endereço inválido ou reservado. Use de 3 a 40 letras minúsculas, números ou hífen.', status: 400 });
    if (db.prepare('SELECT 1 FROM businesses WHERE slug = ?').get(slug)) return renderPanel(req, res, { error: 'Esse endereço já está em uso.', status: 409 });
    db.prepare("UPDATE businesses SET slug=?, updated_at=datetime('now') WHERE id=?").run(slug, biz.id);
    res.redirect(303, '/painel?salvo=1');
  });

  function readItem(req, biz) {
    const b = req.body;
    const name = clip(b.name, 80);
    if (!name) throw new UserError('Informe o nome do item.');
    const price = parsePrice(b.price);
    if (price == null) throw new UserError('Preço inválido. Use, por exemplo, 25,90.');
    let duration = null;
    if (biz.mode === 'agendamento' && String(b.duration || '').trim()) {
      duration = Number(b.duration);
      if (!Number.isInteger(duration) || duration < 5 || duration > 600) throw new UserError('Duração deve ser entre 5 e 600 minutos.');
    }
    return { name, price, duration, category: clip(b.category, 40), description: clip(b.description, 300), active: b.active === '1' ? 1 : 0 };
  }

  app.post('/painel/itens', requireUser, withFiles([{ name: 'photo', maxCount: 1 }]), (req, res) => {
    if (req.uploadError) return renderPanel(req, res, { error: req.uploadError, status: 400 });
    const biz = ownBusiness(req);
    try {
      const it = readItem(req, biz);
      const photo = req.files?.photo?.[0] ? saveImage(req.files.photo[0]) : null;
      db.prepare('INSERT INTO items (business_id, category, name, description, price_cents, duration_min, photo, active) VALUES (?,?,?,?,?,?,?,?)')
        .run(biz.id, it.category, it.name, it.description, it.price, it.duration, photo, it.active);
    } catch (e) {
      if (e instanceof UserError) return renderPanel(req, res, { error: e.message, status: 400 });
      throw e;
    }
    res.redirect(303, '/painel?salvo=1');
  });

  const ownItem = (req, biz) => db.prepare('SELECT * FROM items WHERE id = ? AND business_id = ?').get(Number(req.params.id), biz.id);

  app.post('/painel/itens/:id', requireUser, withFiles([{ name: 'photo', maxCount: 1 }]), (req, res) => {
    if (req.uploadError) return renderPanel(req, res, { error: req.uploadError, status: 400 });
    const biz = ownBusiness(req);
    const item = ownItem(req, biz);
    if (!item) return res.status(404).send(views.notFound({ homeUrl }));
    try {
      const it = readItem(req, biz);
      let photo = req.body.remove_photo === '1' ? null : item.photo;
      if (req.files?.photo?.[0]) photo = saveImage(req.files.photo[0]);
      db.prepare('UPDATE items SET category=?, name=?, description=?, price_cents=?, duration_min=?, photo=?, active=? WHERE id=?')
        .run(it.category, it.name, it.description, it.price, it.duration, photo, it.active, item.id);
      if (photo !== item.photo) removeImage(item.photo);
    } catch (e) {
      if (e instanceof UserError) return renderPanel(req, res, { error: e.message, status: 400 });
      throw e;
    }
    res.redirect(303, '/painel?salvo=1');
  });

  app.post('/painel/itens/:id/excluir', requireUser, (req, res) => {
    const biz = ownBusiness(req);
    const item = ownItem(req, biz);
    if (!item) return res.status(404).send(views.notFound({ homeUrl }));
    db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
    removeImage(item.photo);
    res.redirect(303, '/painel?salvo=1');
  });

  app.use((req, res) => res.status(404).send(views.notFound({ homeUrl })));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.status === 404 || err.statusCode === 404) return res.status(404).send(views.notFound({ homeUrl }));
    console.error(err);
    res.status(500).send('Erro interno. Tente novamente.');
  });

  app.locals.db = db;
  return app;
}

class UserError extends Error {}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp({ publicPort: process.env.PUBLIC_PORT ?? (process.env.BASE_DOMAIN ? '' : String(port)) });
  app.listen(port, () => console.log(`SystemCorp rodando em http://localhost:${port}`));
}

module.exports = { createApp };

'use strict';

// Tipos de empresa e o modo de atendimento padrão de cada um.
const KINDS = {
  barbearia: { label: 'Barbearia', mode: 'agendamento' },
  salao: { label: 'Salão de beleza', mode: 'agendamento' },
  hamburgueria: { label: 'Hamburgueria', mode: 'pedidos' },
  pizzaria: { label: 'Pizzaria', mode: 'pedidos' },
  lanchonete: { label: 'Lanchonete', mode: 'pedidos' },
  restaurante: { label: 'Restaurante', mode: 'pedidos' },
  outro: { label: 'Outro', mode: 'pedidos' },
};

// Nomes que não podem virar subdomínio de empresa.
const RESERVED = new Set([
  'www', 'app', 'api', 'admin', 'painel', 'mail', 'email', 'smtp', 'ftp', 'cdn',
  'static', 'uploads', 'cadastro', 'entrar', 'sair', 'suporte', 'ajuda', 'blog',
  'systemcorp', 'sistema', 'assets', 'localhost', 'teste', 'test', 'dev', 'staging',
]);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "Monstro Burguer!" -> "monstroburguer"
function slugify(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 40);
}

// Regras de um subdomínio válido escolhido pela própria empresa.
function validSlug(slug) {
  return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) && !slug.includes('--') && !RESERVED.has(slug);
}

// "25,90" | "25.90" | "R$ 1.234,50" -> centavos, ou null se inválido.
function parsePrice(input) {
  let s = String(input ?? '').replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

function formatPrice(cents) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Número de WhatsApp no formato que o wa.me aceita (com 55 do Brasil).
function waDigits(input) {
  const d = String(input || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return '55' + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d;
  return '';
}

// Confere o tipo real do arquivo pelos primeiros bytes, não pelo nome.
function imageExt(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

module.exports = { KINDS, RESERVED, esc, slugify, validSlug, parsePrice, formatPrice, waDigits, imageExt, clip };

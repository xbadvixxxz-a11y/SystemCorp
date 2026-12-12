# Plataforma SystemCorp

Sistema em que empresas criam a própria página na SystemCorp.

Ele roda junto com o site de planos, **na mesma página**: o `index.html` da raiz do repositório mostra a **Opção 1** (site próprio, criado do zero) e a **Opção 2** (perfil da empresa no sistema, seção `#sistema`). Quando a página é servida por este sistema, o botão "Criar meu perfil" vai para o cadastro e aparece o link "Já tenho conta: entrar". No GitHub Pages, que não roda servidor, o botão vai para o WhatsApp.

O que o sistema faz:

- **Cadastro e login** do dono da empresa.
- **Painel** para editar nome, tipo, descrição, logo, foto de capa, WhatsApp, telefone, Instagram, endereço, horário e taxa de entrega.
- **Cardápio ou serviços** com foto, nome, categoria, descrição, preço e, para agendamento, duração. Cada item pode ser escondido sem ser apagado.
- **Página pública** de cada empresa em `nome.seudominio.com.br`. O nome é gerado a partir do nome da empresa ("Monstro Burguer" vira `monstroburguer`) e o dono pode trocá-lo no painel.
- **Pedidos (delivery e retirada)**: o cliente monta o carrinho, informa nome, endereço, pagamento e troco, e o pedido vai pronto para o WhatsApp da empresa.
- **Agendamento** (barbearias, salões): o cliente escolhe serviço, dia e horário, e o pedido de agendamento vai para o WhatsApp.

**Mensalidade para as empresas: R$ 79,90 por mês.** O valor aparece na seção "Opção 2" do `index.html` da raiz do repositório.

Tipos já previstos: barbearia, salão, hamburgueria, pizzaria, lanchonete, restaurante e outro. O modo de atendimento (pedidos ou agendamento) vem do tipo e pode ser trocado no painel.

## Rodar no computador

Precisa do **Node.js 22.5 ou mais novo**.

```bash
cd plataforma
npm install
npm start
```

Abra http://localhost:3000 (planos e sistema na mesma página). As páginas das empresas abrem em `http://nome.localhost:3000` (Chrome e Firefox entendem `*.localhost`) e também em `http://localhost:3000/e/nome`.

Testes automáticos: `npm test`.

## Onde ficam os dados

Tudo fica na pasta `data/` (fora do Git):

- `data/systemcorp.db`: banco de dados SQLite com contas, empresas e itens.
- `data/uploads/`: fotos enviadas.

**Faça backup dessa pasta.** É tudo o que o sistema precisa para ser restaurado.

## Colocar no ar com o seu domínio

O exemplo abaixo usa `seudominio.com.br`. Troque pelo domínio que você registrar.

### Jeito fácil: instalador automático

1. Contrate uma VPS com **Ubuntu 22.04 ou 24.04** (1 GB de memória já basta) e um domínio (no registro.br, por exemplo).
2. Faça o passo **2. DNS** abaixo.
3. Entre na VPS pelo terminal do painel da hospedagem (ou por SSH, como root) e cole, trocando pelo seu domínio:

```bash
curl -fsSL https://raw.githubusercontent.com/xbadvixxxz-a11y/SystemCorp/main/plataforma/instalar.sh | bash -s seudominio.com.br
```

Ele instala o Node.js e o Caddy, baixa o site do GitHub e deixa tudo rodando com HTTPS. Para atualizar depois de uma mudança no site, cole a mesma linha de novo; empresas, contas e fotos não são apagadas (ficam em `/var/lib/systemcorp`).

Os passos 1, 3 e 4 abaixo são o que o instalador faz, para quem preferir fazer à mão.

### 1. Servidor

Uma VPS com Linux (Hostinger VPS, Contabo, DigitalOcean etc.). Instale o Node.js 22 e o [Caddy](https://caddyserver.com/docs/install), que cuida do HTTPS sozinho.

### 2. DNS

No painel do domínio (registro.br, por exemplo), crie registros **A** apontando para o IP da VPS:

| Nome | Tipo | Valor |
|---|---|---|
| *(vazio)* | A | IP da VPS |
| www | A | IP da VPS |
| `*` | A | IP da VPS |

O registro `*` (curinga) faz qualquer `nome.seudominio.com.br` chegar ao servidor.

### 3. Rodar o sistema

```bash
cd plataforma
npm install --omit=dev
BASE_DOMAIN=seudominio.com.br PUBLIC_PROTO=https TRUST_PROXY=1 PORT=3000 npm start
```

Para ele reiniciar sozinho, crie um serviço do systemd em `/etc/systemd/system/systemcorp.service`:

```ini
[Unit]
Description=Plataforma SystemCorp
After=network.target

[Service]
WorkingDirectory=/caminho/para/SystemCorp/plataforma
Environment=BASE_DOMAIN=seudominio.com.br
Environment=PUBLIC_PROTO=https
Environment=TRUST_PROXY=1
Environment=PORT=3000
ExecStart=/usr/bin/npm start
Restart=always

[Install]
WantedBy=multi-user.target
```

E ative com `sudo systemctl enable --now systemcorp`.

### 4. HTTPS para todos os subdomínios

Em `/etc/caddy/Caddyfile`:

```
{
	on_demand_tls {
		ask http://localhost:3000/_tls-check
	}
}

https:// {
	tls {
		on_demand
	}
	reverse_proxy localhost:3000
}
```

Depois rode `sudo systemctl reload caddy`. O Caddy pede o certificado de cada subdomínio na primeira visita e pergunta ao sistema (`/_tls-check`) se aquele endereço existe, para não emitir certificado para nomes inventados.

## Configurações

| Variável | Para quê | Padrão |
|---|---|---|
| `BASE_DOMAIN` | Domínio principal; as empresas ficam em `nome.BASE_DOMAIN` | `localhost` |
| `PUBLIC_PROTO` | `https` em produção | `http` |
| `PORT` | Porta do servidor | `3000` |
| `PUBLIC_PORT` | Porta mostrada nos links (só para testes locais) | a mesma de `PORT` sem `BASE_DOMAIN`; nenhuma com ele |
| `TRUST_PROXY` | `1` quando roda atrás do Caddy ou de outro proxy | desligado |
| `DATA_DIR` | Pasta do banco e das fotos | `plataforma/data` |
| `SITE_DIR` | Pasta do site de planos (`index.html` e `assets/`) | a raiz do repositório |

## Próximos passos possíveis

- Cobrança da mensalidade das empresas (Mercado Pago, Stripe ou Asaas).
- Recuperação de senha por e-mail.
- Agenda com horários bloqueados e confirmação automática.
- Painel da SystemCorp para ver e gerenciar todas as empresas cadastradas.

#!/usr/bin/env bash
# Instala (ou atualiza) o site da SystemCorp com o sistema para empresas
# numa VPS Ubuntu/Debian nova. Uso, como root:
#
#   curl -fsSL https://raw.githubusercontent.com/xbadvixxxz-a11y/SystemCorp/main/plataforma/instalar.sh | bash -s seudominio.com.br
#
# Rodar de novo com o mesmo domínio atualiza para a versão mais nova do GitHub,
# sem apagar empresas, contas ou fotos.
set -euo pipefail

DOMINIO="${1:-}"
REPO="https://github.com/xbadvixxxz-a11y/SystemCorp.git"
APP_DIR=/opt/SystemCorp
DATA_DIR=/var/lib/systemcorp
PORTA=3000

falha() { echo "ERRO: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || falha "rode como root (ou com sudo)."
DOMINIO="$(echo "$DOMINIO" | tr 'A-Z' 'a-z' | sed -E 's#^https?://##; s#^www\.##; s#/.*$##')"
[[ "$DOMINIO" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || falha "informe o domínio. Exemplo: bash -s seudominio.com.br"
command -v apt-get >/dev/null || falha "este instalador é para Ubuntu ou Debian."

echo "==> Instalando pacotes básicos"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl git gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "==> Instalando Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  echo "==> Instalando Caddy (HTTPS automático)"
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Baixando o site e o sistema"
id systemcorp >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin systemcorp
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --quiet origin main
  git -C "$APP_DIR" reset --quiet --hard origin/main
else
  git clone --quiet --depth 1 "$REPO" "$APP_DIR"
fi
(cd "$APP_DIR/plataforma" && npm ci --omit=dev --no-audit --no-fund)
mkdir -p "$DATA_DIR"
chown -R systemcorp:systemcorp "$DATA_DIR"

echo "==> Configurando o serviço"
cat > /etc/systemd/system/systemcorp.service <<EOF
[Unit]
Description=SystemCorp (site e sistema para empresas)
After=network.target

[Service]
User=systemcorp
WorkingDirectory=$APP_DIR/plataforma
Environment=BASE_DOMAIN=$DOMINIO
Environment=PUBLIC_PROTO=https
Environment=TRUST_PROXY=1
Environment=PORT=$PORTA
Environment=DATA_DIR=$DATA_DIR
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always

[Install]
WantedBy=multi-user.target
EOF

cat > /etc/caddy/Caddyfile <<EOF
{
	on_demand_tls {
		ask http://localhost:$PORTA/_tls-check
	}
}

https:// {
	tls {
		on_demand
	}
	reverse_proxy localhost:$PORTA
}

http:// {
	redir https://{host}{uri} permanent
}
EOF

systemctl daemon-reload
systemctl enable --quiet systemcorp caddy
systemctl restart systemcorp
systemctl reload caddy 2>/dev/null || systemctl restart caddy

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
fi

for i in $(seq 30); do
  curl -fs -o /dev/null "http://localhost:$PORTA/_tls-check?domain=$DOMINIO" && break
  sleep 1
done
curl -fs -o /dev/null "http://localhost:$PORTA/_tls-check?domain=$DOMINIO" || falha "o sistema não iniciou. Veja: journalctl -u systemcorp -n 50"

echo
echo "Pronto! Abra https://$DOMINIO"
echo "As empresas ficam em https://nome.$DOMINIO"
echo "Os dados (contas, perfis e fotos) ficam em $DATA_DIR. Faça backup dessa pasta."

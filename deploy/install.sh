#!/usr/bin/env bash
# روزانه — نصب‌کنندهٔ خودکار برای سرور لینوکس (ابرآروان، Ubuntu/Debian)
#
# نصب با یک فرمان:
#   curl -fsSL https://raw.githubusercontent.com/prothorax/Roozaneh/main/deploy/install.sh | sudo bash
#
# با دامنه و SSL خودکار:
#   curl -fsSL .../install.sh | sudo bash -s -- --domain app.example.com --email you@example.com
#
# از داخل پوشهٔ پروژه (بدون گیت‌هاب):
#   sudo bash deploy/install.sh
#
# اجرای دوباره = به‌روزرسانی؛ داده‌ها و رمز پایگاه‌داده حفظ می‌شوند.

set -Eeuo pipefail
trap 'echo "× خطا در خط $LINENO — نصب متوقف شد." >&2' ERR

APP_NAME="روزانه"
APP_DIR="${APP_DIR:-/opt/roozaneh}"
APP_USER="${APP_USER:-roozaneh}"
SERVICE_NAME="${SERVICE_NAME:-roozaneh}"
PORT="${PORT:-80}"
DB_NAME="${DB_NAME:-roozaneh}"
DB_USER="${DB_USER:-roozaneh}"
DOMAIN="${DOMAIN:-}"
EMAIL="${EMAIL:-}"
REPO_URL="${REPO_URL:-https://github.com/prothorax/Roozaneh.git}"
BRANCH="${BRANCH:-main}"
NODE_MAJOR="${NODE_MAJOR:-22}"
NPM_REGISTRY="${NPM_REGISTRY:-}"
SRC_DIR="${SRC_DIR:-}"
USE_EXTERNAL_DB="${USE_EXTERNAL_DB:-0}"
DB_URL_OVERRIDE="${DB_URL_OVERRIDE:-}"

ENV_FILE=""

say()  { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[1;33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[1;31m× %s\033[0m\n' "$*" >&2; exit 1; }

usage() {
  cat <<'HELP'
نصب‌کنندهٔ روزانه

گزینه‌ها:
  --domain <name>    دامنهٔ برنامه؛ nginx و گواهی HTTPS خودکار نصب می‌شود
  --email <address>  ایمیل برای گواهی Let's Encrypt (پیش‌فرض: admin@<domain>)
  --port <number>    پورت برنامه (پیش‌فرض ۸۰؛ با دامنه، ۸۰۸۰ پشت nginx)
  --dir <path>       مسیر نصب (پیش‌فرض /opt/roozaneh)
  --repo <url>       مخزن گیت (پیش‌فرض مخزن رسمی روزانه)
  --branch <name>    شاخهٔ نصب (پیش‌فرض main)
  --src <path>       نصب از پوشهٔ محلی به‌جای گیت‌هاب
  --registry <url>   رجیستری npm دلخواه (برای شبکه‌های محدود)
  --external-db --db-url <url>   استفاده از پایگاه‌دادهٔ بیرونی به‌جای PostgreSQL محلی
  -h, --help         همین راهنما
HELP
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain)      DOMAIN="${2:-}"; shift 2 ;;
    --email)       EMAIL="${2:-}"; shift 2 ;;
    --port)        PORT="${2:-}"; shift 2 ;;
    --dir)         APP_DIR="${2:-}"; shift 2 ;;
    --repo)        REPO_URL="${2:-}"; shift 2 ;;
    --branch)      BRANCH="${2:-}"; shift 2 ;;
    --src)         SRC_DIR="${2:-}"; shift 2 ;;
    --registry)    NPM_REGISTRY="${2:-}"; shift 2 ;;
    --db-url)      DB_URL_OVERRIDE="${2:-}"; shift 2 ;;
    --external-db) USE_EXTERNAL_DB="1"; shift ;;
    -h|--help)     usage; exit 0 ;;
    *)             die "گزینهٔ ناشناخته: $1 (با --help راهنما را ببینید)" ;;
  esac
done

# ---------- دسترسی ریشه ----------

if [ "$(id -u)" -ne 0 ]; then
  if [ -f "${BASH_SOURCE[0]:-}" ] && command -v sudo >/dev/null 2>&1; then
    exec sudo -E bash "${BASH_SOURCE[0]}" "$@"
  fi
  die "این نصب‌کننده باید با root اجرا شود:  curl -fsSL <آدرس> | sudo bash"
fi

export DEBIAN_FRONTEND=noninteractive

if ! command -v apt-get >/dev/null 2>&1; then
  die "این نسخه برای Ubuntu/Debian نوشته شده است. روی سیستم‌های دیگر از Dockerfile استفاده کنید."
fi

if [ -n "$DOMAIN" ] && [ "$PORT" = "80" ]; then
  PORT=8080
fi

# اگر پورت انتخاب‌شده در اختیار برنامهٔ دیگری است، پیش از نصب هر چیزی روشن بگو
preflight_port() {
  command -v ss >/dev/null 2>&1 || return 0
  ss -ltn "sport = :$PORT" 2>/dev/null | grep -q LISTEN || return 0
  if systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
    return 0
  fi
  die "پورت ${PORT} در اختیار برنامهٔ دیگری است. یا آن برنامه را متوقف کنید یا نصب را با --port 8080 اجرا کنید."
}
preflight_port

server_ip() {
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')" || ip=""
  [ -n "$ip" ] || ip="<IP-سرور>"
  printf '%s' "$ip"
}

# ---------- بسته‌های پایه ----------

say "آماده‌سازی بسته‌های پایه"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git sudo >/dev/null
ok "ابزارهای پایه آماده‌اند"

# ---------- Node.js ----------

node_major() {
  command -v node >/dev/null 2>&1 || { echo 0; return; }
  node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0
}

if [ "$(node_major)" -lt 20 ]; then
  say "نصب Node.js ${NODE_MAJOR}"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" -o /tmp/roozaneh-nodesource.sh
  bash /tmp/roozaneh-nodesource.sh >/dev/null
  apt-get install -y -qq nodejs >/dev/null
  rm -f /tmp/roozaneh-nodesource.sh
  ok "Node.js $(node -v) نصب شد"
else
  ok "Node.js $(node -v) از قبل نصب است"
fi

command -v npm >/dev/null 2>&1 || die "npm پیدا نشد؛ نصب Node.js کامل نشده است."

# ---------- کاربر و پوشه ----------

say "ساخت کاربر و پوشهٔ برنامه"
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
  ok "کاربر سیستمی «$APP_USER» ساخته شد"
else
  ok "کاربر «$APP_USER» از قبل وجود دارد"
fi
mkdir -p "$APP_DIR"
ENV_FILE="$APP_DIR/.env"

# ---------- پایگاه‌دادهٔ محلی ----------

rand_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    od -An -tx1 -N24 /dev/urandom | tr -d ' \n'
  fi
}

existing_db_url() {
  [ -f "$ENV_FILE" ] || return 0
  grep -m1 '^DATABASE_URL=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true
}

create_role_and_db() {
  local password="$1"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q >/dev/null <<SQL
do \$\$
begin
  if not exists (select from pg_roles where rolname = '${DB_USER}') then
    create role ${DB_USER} login password '${password}';
  else
    alter role ${DB_USER} with login password '${password}';
  end if;
end
\$\$;
SQL
  if ! sudo -u postgres psql -tAc "select 1 from pg_database where datname='${DB_NAME}'" | grep -q 1; then
    sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}"
    ok "پایگاه‌دادهٔ «${DB_NAME}» ساخته شد"
  else
    ok "پایگاه‌دادهٔ «${DB_NAME}» از قبل وجود دارد"
  fi
}

DB_URL=""
if [ "$USE_EXTERNAL_DB" = "1" ]; then
  [ -n "$DB_URL_OVERRIDE" ] || die "با --external-db باید --db-url هم بدهید."
  DB_URL="$DB_URL_OVERRIDE"
  ok "استفاده از پایگاه‌دادهٔ بیرونی"
else
  say "راه‌اندازی PostgreSQL"
  if ! command -v psql >/dev/null 2>&1; then
    apt-get install -y -qq postgresql >/dev/null
    ok "PostgreSQL نصب شد"
  else
    ok "PostgreSQL از قبل نصب است"
  fi
  systemctl enable --now postgresql >/dev/null 2>&1 || service postgresql start || die "راه‌اندازی PostgreSQL ممکن نشد."
  # چند لحظه صبر تا سوکت آماده شود
  for _ in $(seq 1 20); do
    if sudo -u postgres psql -tAc 'select 1' >/dev/null 2>&1; then break; fi
    sleep 1
  done
  DB_URL="$(existing_db_url)"
  if [ -n "$DB_URL" ]; then
    ok "رمز پایگاه‌دادهٔ قبلی حفظ شد"
  else
    DB_PASS="$(rand_hex)"
    create_role_and_db "$DB_PASS"
    DB_URL="postgresql://${DB_USER}:${DB_PASS}@127.0.0.1:5432/${DB_NAME}"
  fi
fi

# ---------- کد برنامه ----------

say "دریافت کد برنامه"

script_dir=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

is_app_dir() { [ -f "$1/server/index.js" ] && [ -f "$1/package.json" ]; }

if [ -z "$SRC_DIR" ] && [ -n "$script_dir" ] && is_app_dir "$script_dir/.."; then
  SRC_DIR="$(cd "$script_dir/.." && pwd)"
  ok "نصب از پوشهٔ محلی: $SRC_DIR"
fi

codeload_url() {
  case "$REPO_URL" in
    https://github.com/*/*) printf 'https://codeload.github.com/%s/tar.gz/refs/heads/%s' \
      "$(printf '%s' "$REPO_URL" | sed -E 's#https://github\.com/##; s#\.git$##')" "$BRANCH" ;;
    *) printf '' ;;
  esac
}

if [ -n "$SRC_DIR" ]; then
  [ -d "$SRC_DIR" ] || die "پوشهٔ منبع پیدا نشد: $SRC_DIR"
  [ "$(cd "$SRC_DIR" && pwd)" != "$(cd "$APP_DIR" && pwd)" ] \
    || die "مسیر نصب و پوشهٔ منبع یکی است؛ --dir را جای دیگری بدهید."
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete --exclude '.git' --exclude 'node_modules' --exclude '.env' --exclude '.env.*' \
      --exclude '.dockerignore' "$SRC_DIR/" "$APP_DIR/"
  else
    find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' -exec rm -rf {} +
    tar -C "$SRC_DIR" --exclude='./.git' --exclude='./node_modules' --exclude='./.env' \
      --exclude='./.env.*' -cf - . | tar -C "$APP_DIR" -xf -
  fi
  ok "فایل‌های برنامه کپی شدند"
elif [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH" >/dev/null 2>&1 \
    || die "دریافت نسخهٔ تازه از مخزن ممکن نشد."
  git -C "$APP_DIR" reset --hard "origin/$BRANCH" >/dev/null
  ok "کد برنامه به‌روز شد"
else
  staging="$(mktemp -d)"
  if git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$staging/app" >/dev/null 2>&1; then
    find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' -exec rm -rf {} +
    cp -a "$staging/app/." "$APP_DIR/"
    rm -rf "$staging"
    ok "مخزن گیت دریافت شد"
  else
    rm -rf "$staging"
    archive="$(codeload_url)"
    [ -n "$archive" ] || die "دریافت کد برنامه ممکن نشد؛ با --src پوشهٔ پروژه را بدهید."
    warn "کلون گیت انجام نشد؛ دریافت از آرشیو رسمی GitHub"
    find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' -exec rm -rf {} +
    curl -fsSL "$archive" | tar -xz -C "$APP_DIR" --strip-components=1 \
      || die "دانلود آرشیو برنامه ممکن نشد."
    ok "آرشیو برنامه دریافت و باز شد"
  fi
fi

is_app_dir "$APP_DIR" || die "فایل‌های برنامه کامل نیستند (server/index.js پیدا نشد)."
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

# ---------- فایل تنظیمات ----------

say "نوشتن تنظیمات برنامه"

touch "$ENV_FILE"

set_env_key() {
  local key="$1" value="$2" file="$3"
  awk -v k="$key" -v v="$value" '
    BEGIN { done = 0 }
    $0 ~ "^" k "=" { if (!done) { print k "=" v; done = 1 } ; next }
    { print }
    END { if (!done) print k "=" v }
  ' "$file" > "${file}.tmp"
  mv "${file}.tmp" "$file"
}

set_env_key NODE_ENV production "$ENV_FILE"
set_env_key PORT "$PORT" "$ENV_FILE"
# با دامنه، nginx پروکسی است و تنها همان معتبر است؛ بدون دامنه پورت مستقیم باز است و نباید به X-Forwarded-For اعتماد شود
if [ -n "$DOMAIN" ]; then set_env_key TRUST_PROXY 1 "$ENV_FILE"; else set_env_key TRUST_PROXY 0 "$ENV_FILE"; fi
set_env_key DATABASE_URL "$DB_URL" "$ENV_FILE"
if [ "$USE_EXTERNAL_DB" = "1" ]; then
  : # تنظیم SSL پایگاه‌دادهٔ بیرونی را به کار خودتان واگذار می‌کنیم
else
  set_env_key DATABASE_SSL disable "$ENV_FILE"
fi

chown "$APP_USER:$APP_USER" "$ENV_FILE"
chmod 600 "$ENV_FILE"
ok "تنظیمات در $ENV_FILE نوشته شد (دسترسی ۶۰۰، فقط root و برنامه)"

# ---------- نصب وابستگی‌ها ----------

say "نصب وابستگی‌های Node"
cd "$APP_DIR"
if [ -n "$NPM_REGISTRY" ]; then
  sudo -u "$APP_USER" -H npm install --omit=dev --no-audit --no-fund --no-progress \
    --registry "$NPM_REGISTRY" >/dev/null
else
  sudo -u "$APP_USER" -H npm install --omit=dev --no-audit --no-fund --no-progress >/dev/null
fi
ok "وابستگی‌ها نصب شدند"

# ---------- سرویس systemd ----------

say "ساخت سرویس سیستمی"
NODE_BIN="$(command -v node)"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<UNIT
[Unit]
Description=${APP_NAME} — Roozaneh
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=${NODE_BIN} server/index.js
Restart=always
RestartSec=3
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null 2>&1 || true
systemctl restart "$SERVICE_NAME"
ok "سرویس «$SERVICE_NAME» فعال و اجرا شد"

# ---------- دیوار آتش ----------

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  ok "پورت‌های ۸۰ و ۴۴۳ در ufw باز شدند"
fi

# ---------- بررسی سلامت ----------

say "بررسی اجرای برنامه"
health_ok=0
for _ in $(seq 1 40); do
  if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" >/tmp/roozaneh-health.json 2>/dev/null; then
    health_ok=1
    break
  fi
  sleep 1
done

if [ "$health_ok" = "1" ]; then
  if grep -q '"db":true' /tmp/roozaneh-health.json; then
    ok "برنامه اجرا شد و اتصال پایگاه‌داده برقرار است"
  else
    warn "برنامه اجرا شد اما اتصال پایگاه‌داده برقرار نیست؛ لاگ را ببینید: journalctl -u ${SERVICE_NAME} -n 50"
  fi
else
  warn "سلامت برنامه پاسخ نداد. لاگ را ببینید: journalctl -u ${SERVICE_NAME} -n 80 --no-pager"
fi
rm -f /tmp/roozaneh-health.json

# ---------- دامنه و SSL (اختیاری) ----------

if [ -n "$DOMAIN" ]; then
  say "راه‌اندازی nginx و گواهی SSL برای $DOMAIN"
  [ -n "$EMAIL" ] || EMAIL="admin@${DOMAIN}"
  apt-get install -y -qq nginx certbot python3-certbot-nginx >/dev/null

  cat > "/etc/nginx/sites-available/${SERVICE_NAME}" <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    client_max_body_size 12m;

    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 75s;
        proxy_send_timeout 75s;
    }
}
CONF

  ln -sf "/etc/nginx/sites-available/${SERVICE_NAME}" "/etc/nginx/sites-enabled/${SERVICE_NAME}"
  if [ -L /etc/nginx/sites-enabled/default ]; then
    rm -f /etc/nginx/sites-enabled/default
  fi
  if nginx -t >/dev/null 2>&1; then
    systemctl reload nginx
    ok "nginx پیکربندی و بارگذاری شد"
  else
    warn "پیکربندی nginx خطا داشت؛ ادامه می‌دهیم بدون آن"
  fi

  if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect >/dev/null 2>&1; then
    ok "گواهی HTTPS برای $DOMAIN نصب شد"
  else
    warn "گواهی HTTPS نصب نشد؛ مطمئن شوید DNS دامنه به IP سرور اشاره می‌کند، بعد دوباره اجرا کنید"
  fi
fi

# ---------- گزارش پایانی ----------

ip="$(server_ip)"
if [ -n "$DOMAIN" ]; then
  url="https://${DOMAIN}"
  alt="http://${ip}"
else
  url="http://${ip}"
  alt=""
fi

cat <<SUMMARY

$(printf '\033[1;32m')──────────────────────────────────────────────
  ${APP_NAME} نصب و اجرا شد
──────────────────────────────────────────────$(printf '\033[0m')

  نشانی برنامه:   ${url}${alt:+   (یا ${alt})}
  پوشهٔ نصب:       ${APP_DIR}
  تنظیمات:        ${ENV_FILE}   (دسترسی ۶۰۰)
  سرویس:          ${SERVICE_NAME}

  نخستین حسابی که در صفحهٔ ورود بسازید، مدیر برنامه می‌شود.

  لاگ زنده:       journalctl -u ${SERVICE_NAME} -f
  وضعیت:          systemctl status ${SERVICE_NAME}
  راه‌اندازی مجدد:  systemctl restart ${SERVICE_NAME}
  به‌روزرسانی:     همین فرمان نصب را دوباره اجرا کنید

  نکته: اعلان‌های مرورگر (Web Push) فقط روی HTTPS کار می‌کنند؛
  برای فعال‌کردنشان دامنه بدهید:  ... | sudo bash -s -- --domain app.example.com

SUMMARY

if [ -z "$DOMAIN" ]; then
  warn "بدون دامنه، برنامه روی http://${ip} بالا می‌آید و اعلان مرورگر کار نمی‌کند."
fi

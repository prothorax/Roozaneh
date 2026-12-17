#!/usr/bin/env bash
# روزانه — نصب‌کنندهٔ خودکار برای سرور لینوکس (Ubuntu/Debian)
#
# ساده‌ترین حالت، فقط این:
#   curl -fsSL https://raw.githubusercontent.com/prothorax/Roozaneh/main/deploy/install.sh | sudo bash
#
# نصب‌کننده چند سؤال کوتاه می‌پرسد (دامنه و حساب مدیر) و بقیه را خودش انجام می‌دهد.
# اجرای دوباره = به‌روزرسانی؛ داده‌ها، رمز پایگاه‌داده و حساب مدیر حفظ می‌شوند.
#
# بدون پرسش (برای اسکریپت یا نصب خودکار):
#   curl -fsSL .../install.sh | sudo bash -s -- --domain app.example.com --email you@example.com \
#     --admin-email you@example.com --admin-password 'YourStrongPass!9' --yes
#
# از داخل پوشهٔ پروژه (بدون گیت‌هاب):
#   sudo bash deploy/install.sh

set -Eeuo pipefail

on_error() {
  printf '\n\033[1;31m× نصب متوقف شد (خط %s).\033[0m\n' "${1:-?}" >&2
  printf '  اگر سرویس ساخته شده، لاگ را ببینید:\n    journalctl -u %s -n 80 --no-pager\n' "${SERVICE_NAME:-roozaneh}" >&2
}
trap 'on_error "$LINENO"' ERR

APP_NAME="روزانه"
APP_DIR="${APP_DIR:-/opt/roozaneh}"
APP_USER="${APP_USER:-roozaneh}"
SERVICE_NAME="${SERVICE_NAME:-roozaneh}"
PORT="${PORT:-}"
DB_NAME="${DB_NAME:-roozaneh}"
DB_USER="${DB_USER:-roozaneh}"
DOMAIN="${DOMAIN:-}"
EMAIL="${EMAIL:-}"
ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
ASSUME_YES="${ASSUME_YES:-0}"
REPO_URL="${REPO_URL:-https://github.com/prothorax/Roozaneh.git}"
BRANCH="${BRANCH:-main}"
NODE_MAJOR="${NODE_MAJOR:-22}"
NPM_REGISTRY="${NPM_REGISTRY:-}"
SRC_DIR="${SRC_DIR:-}"
USE_EXTERNAL_DB="${USE_EXTERNAL_DB:-0}"
DB_URL_OVERRIDE="${DB_URL_OVERRIDE:-}"

ENV_FILE=""
FIRST_INSTALL=1
# گزینه‌های اصلی برای اجرای دوباره با sudo؛ حلقهٔ زیر $@ را مصرف می‌کند
ORIGINAL_ARGS=("$@")

say()  { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
ok()   { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[1;33m!\033[0m %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
die()  { printf '\n\033[1;31m× %s\033[0m\n' "$*" >&2; exit 1; }

usage() {
  cat <<'HELP'
نصب‌کنندهٔ روزانه

بدون هیچ گزینه‌ای: نصب‌کننده سؤال‌های لازم را می‌پرسد.

گزینه‌ها:
  --domain <name>       دامنهٔ برنامه؛ nginx و گواهی HTTPS خودکار راه می‌افتد
  --email <address>     ایمیل گواهی Let's Encrypt (پیش‌فرض: admin@<domain>)
  --admin-email <mail>  ایمیل حساب مدیر که هنگام نصب ساخته می‌شود
  --admin-password <pw> رمز همان حساب (اگر ندهید، رمز قوی ساخته و چاپ می‌شود)
  --port <number>       پورت داخلی برنامه (اگر آزاد نباشد، خودکار پیدا می‌شود)
  --dir <path>          مسیر نصب (پیش‌فرض /opt/roozaneh)
  --repo <url>          مخزن گیت (پیش‌فرض مخزن رسمی روزانه)
  --branch <name>       شاخهٔ نصب (پیش‌فرض main)
  --src <path>          نصب از پوشهٔ محلی به‌جای گیت‌هاب
  --registry <url>      رجیستری npm دلخواه (برای شبکه‌های محدود)
  --external-db --db-url <url>   پایگاه‌دادهٔ بیرونی به‌جای PostgreSQL محلی
  -y, --yes             هیچ سؤالی نپرس؛ مقدارهای پیش‌فرض را بپذیر
  -h, --help            همین راهنما
HELP
}

while [ $# -gt 0 ]; do
  case "$1" in
    --domain)         DOMAIN="${2:-}"; shift 2 ;;
    --email)          EMAIL="${2:-}"; shift 2 ;;
    --admin-email)    ADMIN_EMAIL="${2:-}"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="${2:-}"; shift 2 ;;
    --port)           PORT="${2:-}"; shift 2 ;;
    --dir)            APP_DIR="${2:-}"; shift 2 ;;
    --repo)           REPO_URL="${2:-}"; shift 2 ;;
    --branch)         BRANCH="${2:-}"; shift 2 ;;
    --src)            SRC_DIR="${2:-}"; shift 2 ;;
    --registry)       NPM_REGISTRY="${2:-}"; shift 2 ;;
    --db-url)         DB_URL_OVERRIDE="${2:-}"; shift 2 ;;
    --external-db)    USE_EXTERNAL_DB="1"; shift ;;
    -y|--yes)         ASSUME_YES="1"; shift ;;
    -h|--help)        usage; exit 0 ;;
    *)                die "گزینهٔ ناشناخته: $1 (با --help راهنما را ببینید)" ;;
  esac
done

# ---------- دسترسی ریشه ----------

if [ "$(id -u)" -ne 0 ]; then
  if [ -f "${BASH_SOURCE[0]:-}" ] && command -v sudo >/dev/null 2>&1; then
    # آرایهٔ خالی با set -u باید بی‌خطر باز شود
    exec sudo -E bash "${BASH_SOURCE[0]}" ${ORIGINAL_ARGS[@]+"${ORIGINAL_ARGS[@]}"}
  fi
  die "این نصب‌کننده باید با root اجرا شود:  curl -fsSL <آدرس> | sudo bash"
fi

export DEBIAN_FRONTEND=noninteractive

if ! command -v apt-get >/dev/null 2>&1; then
  die "این نسخه برای Ubuntu/Debian نوشته شده است. روی سیستم‌های دیگر از Dockerfile استفاده کنید."
fi

# ---------- پرسش‌های کوتاه ----------
#
# با «curl | bash» ورودی استاندارد خودِ اسکریپت است، پس سؤال‌ها باید از /dev/tty خوانده شوند.
# اگر ترمینالی نبود (اجرای خودکار)، مقدارهای داده‌شده یا پیش‌فرض‌ها پذیرفته می‌شوند.

TTY=""
if { : <>/dev/tty; } 2>/dev/null; then TTY=/dev/tty; fi

ask() {
  # ask <نام متغیر> <متن> <مقدار پیش‌فرض>
  local __var="$1" __prompt="$2" __default="${3:-}" __answer=""
  local __current="${!__var:-}"
  if [ -n "$__current" ]; then return 0; fi
  if [ "$ASSUME_YES" = "1" ] || [ -z "$TTY" ]; then
    printf -v "$__var" '%s' "$__default"
    return 0
  fi
  if [ -n "$__default" ]; then
    printf '  %s [%s]: ' "$__prompt" "$__default" >&2
  else
    printf '  %s: ' "$__prompt" >&2
  fi
  IFS= read -r __answer <"$TTY" || __answer=""
  [ -n "$__answer" ] || __answer="$__default"
  printf -v "$__var" '%s' "$__answer"
}

ask_secret() {
  local __var="$1" __prompt="$2" __answer=""
  local __current="${!__var:-}"
  if [ -n "$__current" ]; then return 0; fi
  if [ "$ASSUME_YES" = "1" ] || [ -z "$TTY" ]; then
    printf -v "$__var" '%s' ""
    return 0
  fi
  printf '  %s (خالی = رمز قوی خودکار): ' "$__prompt" >&2
  IFS= read -rs __answer <"$TTY" || __answer=""
  printf '\n' >&2
  printf -v "$__var" '%s' "$__answer"
}

rand_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    od -An -tx1 -N24 /dev/urandom | tr -d ' \n'
  fi
}

server_ip() {
  local ip
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')" || ip=""
  [ -n "$ip" ] || ip="<IP-سرور>"
  printf '%s' "$ip"
}

# رمزی که قواعد سرور را رعایت کند: دست‌کم ۱۰ نویسه، حرف بزرگ و کوچک، عدد، نماد، بدون فاصله
generate_password() {
  local hex
  hex="$(rand_hex | cut -c1-16)"
  printf 'Rz%s!9k' "$hex"
}

password_problem() {
  local value="$1"
  local missing=""
  [ ${#value} -ge 10 ] || missing="${missing} دست‌کم ۱۰ نویسه،"
  case "$value" in *[a-z]*) ;; *) missing="${missing} حرف کوچک،" ;; esac
  case "$value" in *[A-Z]*) ;; *) missing="${missing} حرف بزرگ،" ;; esac
  case "$value" in *[0-9]*) ;; *) missing="${missing} عدد،" ;; esac
  case "$value" in *[!A-Za-z0-9]*) ;; *) missing="${missing} نماد،" ;; esac
  case "$value" in *[[:space:]]*) missing="${missing} بدون فاصله،" ;; esac
  if [ -n "$missing" ]; then
    printf 'رمز عبور قوی نیست؛ این موارد لازم است:%s' "$missing"
    return 1
  fi
  return 0
}

# اگر برنامه از قبل نصب است، این اجرا یک به‌روزرسانی است
if [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ] && [ -f "$APP_DIR/.env" ]; then
  FIRST_INSTALL=0
fi

# مقدارهای قبلی باید حفظ شوند؛ وگرنه اجرای دوباره پورت را عوض می‌کند و دامنه را فراموش می‌کند.
read_env_key() {
  local key="$1" file="$APP_DIR/.env"
  [ -f "$file" ] || return 0
  grep -m1 "^${key}=" "$file" 2>/dev/null | cut -d= -f2- || true
}

if [ "$FIRST_INSTALL" = "0" ]; then
  [ -n "$PORT" ] || PORT="$(read_env_key PORT)"
  if [ -z "$DOMAIN" ]; then
    # دامنه در تنظیمات nginx همین برنامه نوشته شده است
    if [ -f "/etc/nginx/sites-available/${SERVICE_NAME}" ]; then
      DOMAIN="$(awk '/server_name/ { print $2; exit }' "/etc/nginx/sites-available/${SERVICE_NAME}" | tr -d ';')"
      [ "$DOMAIN" = "_" ] && DOMAIN=""
    fi
  fi
  if [ -z "$EMAIL" ] && [ -n "$DOMAIN" ]; then
    EMAIL="$(read_env_key CERTBOT_EMAIL)"
  fi
  [ -n "$ADMIN_EMAIL" ] || ADMIN_EMAIL="$(read_env_key INITIAL_ADMIN_EMAIL)"
fi

say "پیش از شروع"

if [ "$FIRST_INSTALL" = "1" ]; then
  info "این نصب تازه است. برنامه، پایگاه‌داده و سرویس خودکار ساخته می‌شوند."
else
  info "روزانه از قبل نصب است؛ کد و تنظیمات به‌روزرسانی می‌شوند و داده‌ها دست‌نخورده می‌مانند."
fi

# پورت ۸۰ معمولاً در اختیار وب‌سرور دیگری است. با دامنه، nginx باید همان را بگیرد.
port_taken() {
  local p="$1"
  command -v ss >/dev/null 2>&1 || return 1
  ss -ltn "sport = :$p" 2>/dev/null | grep -q LISTEN
}

if [ -z "$PORT" ]; then
  if [ -z "$DOMAIN" ]; then
    PORT=8080
    while port_taken "$PORT"; do PORT=$((PORT + 1)); done
    info "برنامه مستقیم روی پورت ${PORT} اجرا می‌شود (پورت آزاد پیدا شد)."
  else
    PORT=8080
  fi
fi

# اگر پورت در اختیار سرویس خودِ روزانه است، این وضعیت طبیعی است (به‌روزرسانی)
port_ours() {
  command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null
}

if [ -n "$DOMAIN" ]; then
  if [ "$PORT" = "80" ]; then PORT=8080; fi
  if port_taken 80; then
    if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx 2>/dev/null; then
      info "nginx از قبل فعال است؛ تنظیمات روزانه کنار بقیهٔ سایت‌ها اضافه می‌شود."
    else
      die "پورت ۸۰ در اختیار برنامهٔ دیگری است (Apache یا سرویس دیگر).
  یا آن را متوقف کنید، یا بدون دامنه نصب کنید تا روزانه روی پورت جدا اجرا شود."
    fi
  fi
else
  if port_taken "$PORT" && ! port_ours; then
    die "پورت ${PORT} در اختیار برنامهٔ دیگری است. نصب را با --port 8090 اجرا کنید."
  fi
fi

# پورت داخلی برنامه در هر حالت باید آزاد باشد (یا مال خودِ روزانه در به‌روزرسانی)
if port_taken "$PORT" && ! port_ours; then
  original="$PORT"
  while port_taken "$PORT"; do PORT=$((PORT + 1)); done
  warn "پورت ${original} آزاد نبود؛ پورت داخلی ${PORT} انتخاب شد."
fi

# ---------- بسته‌های پایه ----------

say "آماده‌سازی بسته‌های پایه"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git sudo openssl >/dev/null
ok "ابزارهای پایه آماده‌اند"

# ---------- Node.js ----------

node_major() {
  command -v node >/dev/null 2>&1 || { echo 0; return; }
  node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0
}

if [ "$(node_major)" -lt 20 ]; then
  say "نصب Node.js ${NODE_MAJOR}"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" -o /tmp/roozaneh-nodesource.sh \
    || die "دریافت نصب‌کنندهٔ Node.js ممکن نشد؛ اتصال اینترنت سرور را بررسی کنید."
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

# ---------- پایگاه‌داده ----------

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
  for _ in $(seq 1 30); do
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
if [ -n "$DOMAIN" ]; then set_env_key TRUST_PROXY 1 "$ENV_FILE"; else set_env_key TRUST_PROXY 0 "$ENV_FILE"; fi
set_env_key DATABASE_URL "$DB_URL" "$ENV_FILE"
if [ "$USE_EXTERNAL_DB" = "1" ]; then
  : # تنظیم SSL پایگاه‌دادهٔ بیرونی به کار خودتان واگذار می‌کنیم
else
  set_env_key DATABASE_SSL disable "$ENV_FILE"
fi
if [ -n "${ADMIN_EMAIL:-}" ]; then
  set_env_key INITIAL_ADMIN_EMAIL "$ADMIN_EMAIL" "$ENV_FILE"
fi
if [ -n "${EMAIL:-}" ] && [ -n "$DOMAIN" ]; then
  set_env_key CERTBOT_EMAIL "$EMAIL" "$ENV_FILE"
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
After=network-online.target postgresql.service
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

# ---------- بررسی سلامت ----------

say "بررسی اجرای برنامه"
health_ok=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" >/tmp/roozaneh-health.json 2>/dev/null; then
    health_ok=1
    break
  fi
  if command -v systemctl >/dev/null 2>&1 && ! systemctl is-active --quiet "$SERVICE_NAME"; then
    break
  fi
  sleep 1
done

if [ "$health_ok" = "1" ] && grep -q '"db":true' /tmp/roozaneh-health.json; then
  ok "برنامه اجرا شد و اتصال پایگاه‌داده برقرار است"
else
  printf '\n--- لاگ سرویس ---\n' >&2
  journalctl -u "$SERVICE_NAME" -n 40 --no-pager >&2 || true
  rm -f /tmp/roozaneh-health.json
  die "برنامه سالم بالا نیامد. متن بالا را ببینید."
fi
rm -f /tmp/roozaneh-health.json

# ---------- حساب مدیر ----------
#
# اگر همین حالا ساخته نشود، اولین کسی که فرم ثبت‌نام را پر کند مدیر می‌شود؛
# روی سرور عمومی این یک خطر واقعی است. پس مدیر را همین‌جا می‌سازیم.

say "ساخت حساب مدیر"

admin_count="$(sudo -u postgres psql -d "$DB_NAME" -tAc "select count(*) from users where role = 'admin'" 2>/dev/null | tr -d '[:space:]')"
user_count="$(sudo -u postgres psql -d "$DB_NAME" -tAc 'select count(*) from users' 2>/dev/null | tr -d '[:space:]')"
admin_count="${admin_count:-0}"
user_count="${user_count:-0}"

if [ "$admin_count" != "0" ]; then
  ok "حساب مدیر از قبل وجود دارد؛ تغییر نکرد."
  ADMIN_CREATED=0
elif [ "$user_count" != "0" ]; then
  warn "کاربرانی بدون نقش مدیر وجود دارند؛ حساب مدیر ساخته نشد. از بخش مدیریت یکی را مدیر کنید."
  ADMIN_CREATED=0
else
  ask ADMIN_EMAIL "ایمیل حساب مدیر" ""
  ask_secret ADMIN_PASSWORD "رمز حساب مدیر"

  ADMIN_GENERATED=0
  if [ -z "$ADMIN_EMAIL" ]; then
    ADMIN_EMAIL="admin@$(server_ip | sed 's/[^0-9.]//g').nip.io"
    warn "ایمیل مدیر داده نشد؛ مقدار موقت «${ADMIN_EMAIL}» گذاشته شد. بعداً در تنظیمات عوضش کنید."
  fi
  if [ -z "$ADMIN_PASSWORD" ]; then
    ADMIN_PASSWORD="$(generate_password)"
    ADMIN_GENERATED=1
  fi
  if ! problem="$(password_problem "$ADMIN_PASSWORD" 2>&1)"; then
    die "${problem:-رمز عبور قوی نیست.}"
  fi

  # هش با همان کد خود برنامه ساخته می‌شود تا قالب scrypt دقیقاً یکی باشد
  ADMIN_HASH="$(cd "$APP_DIR" && ADMIN_PASS_FOR_HASH="$ADMIN_PASSWORD" node --input-type=module -e "
    import { hashPassword } from './server/security.js';
    process.stdout.write(hashPassword(process.env.ADMIN_PASS_FOR_HASH));
  ")" || die "ساخت هش رمز ممکن نشد."

  sudo -u postgres psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q \
    -v ident="$ADMIN_EMAIL" -v hash="$ADMIN_HASH" >/dev/null <<'SQL' || die "ساخت حساب مدیر در پایگاه‌داده ممکن نشد."
insert into users (id, full_name, identifier, kind, role, active, password_hash, subscription)
values (
  'usr_' || substr(md5(random()::text || clock_timestamp()::text), 1, 16),
  'مدیر',
  lower(trim(:'ident')),
  case when position('@' in :'ident') > 0 then 'email' else 'phone' end,
  'admin',
  true,
  :'hash',
  null
);
SQL

  ADMIN_CREATED=1
  ok "حساب مدیر ساخته شد: ${ADMIN_EMAIL}"
fi

# ---------- دامنه و SSL ----------

if [ -n "$DOMAIN" ]; then
  say "راه‌اندازی nginx و گواهی HTTPS برای $DOMAIN"
  [ -n "$EMAIL" ] || EMAIL="admin@${DOMAIN}"
  apt-get install -y -qq nginx certbot python3-certbot-nginx >/dev/null

  NGINX_CONF="/etc/nginx/sites-available/${SERVICE_NAME}"
  cat > "$NGINX_CONF" <<CONF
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

  ln -sf "$NGINX_CONF" "/etc/nginx/sites-enabled/${SERVICE_NAME}"

  # تنظیم پیش‌فرض nginx فقط اگر همان صفحهٔ خوش‌آمدگویی پیش‌فرض باشد کنار گذاشته می‌شود؛
  # سایت دیگری که روی همین سرور اجرا می‌شود هرگز دست نمی‌خورد.
  if [ -L /etc/nginx/sites-enabled/default ] || [ -f /etc/nginx/sites-enabled/default ]; then
    if grep -qs 'Welcome to nginx' /etc/nginx/sites-enabled/default; then
      rm -f /etc/nginx/sites-enabled/default
      ok "صفحهٔ پیش‌فرض nginx کنار گذاشته شد"
    else
      warn "تنظیم /etc/nginx/sites-enabled/default دست نخورد چون سایت دیگری روی آن اجرا می‌شود."
    fi
  fi

  if nginx -t >/dev/null 2>&1; then
    systemctl reload nginx
    ok "nginx پیکربندی و بارگذاری شد"
  else
    nginx -t >&2 || true
    die "پیکربندی nginx خطا داشت. تنظیم بالا را ببینید."
  fi

  if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect >/dev/null 2>&1; then
    ok "گواهی HTTPS برای $DOMAIN نصب شد"
    HTTPS_OK=1
  else
    HTTPS_OK=0
    warn "گواهی HTTPS نصب نشد. مطمئن شوید DNS دامنه به IP این سرور اشاره می‌کند، بعد اجرا کنید:
    certbot --nginx -d ${DOMAIN}"
  fi
else
  HTTPS_OK=0
fi

# ---------- دیوار آتش ----------

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  [ -n "$DOMAIN" ] || ufw allow "${PORT}/tcp" >/dev/null 2>&1 || true
  ok "پورت‌های لازم در ufw باز شدند"
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-service=http >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-service=https >/dev/null 2>&1 || true
  [ -n "$DOMAIN" ] || firewall-cmd --permanent --add-port="${PORT}/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
  ok "پورت‌های لازم در firewalld باز شدند"
fi

# ---------- گزارش پایانی ----------

ip="$(server_ip)"
if [ -n "$DOMAIN" ] && [ "${HTTPS_OK:-0}" = "1" ]; then
  url="https://${DOMAIN}"
elif [ -n "$DOMAIN" ]; then
  url="http://${DOMAIN}"
else
  url="http://${ip}:${PORT}"
fi

cat <<SUMMARY

$(printf '\033[1;32m')──────────────────────────────────────────────
  ${APP_NAME} نصب و اجرا شد
──────────────────────────────────────────────$(printf '\033[0m')

  نشانی برنامه:   ${url}
  پوشهٔ نصب:       ${APP_DIR}
  تنظیمات:        ${ENV_FILE}   (دسترسی ۶۰۰)
  سرویس:          ${SERVICE_NAME}   (پورت داخلی ${PORT})
SUMMARY

if [ "${ADMIN_CREATED:-0}" = "1" ]; then
  cat <<SUMMARY

  $(printf '\033[1;33m')حساب مدیر شما$(printf '\033[0m')
    ایمیل: ${ADMIN_EMAIL}
    رمز:   ${ADMIN_PASSWORD}
  همین حالا یادداشتش کنید؛ دیگر نمایش داده نمی‌شود.
SUMMARY
  if [ "${ADMIN_GENERATED:-0}" = "1" ]; then
    info "این رمز خودکار ساخته شد. بعد از ورود، از تنظیمات عوضش کنید."
  fi
else
  cat <<SUMMARY

  برای ورود، همان حساب مدیر قبلی را به کار ببرید.
SUMMARY
fi

cat <<SUMMARY

  لاگ زنده:        journalctl -u ${SERVICE_NAME} -f
  وضعیت:           systemctl status ${SERVICE_NAME}
  راه‌اندازی مجدد:  systemctl restart ${SERVICE_NAME}
  به‌روزرسانی:      همین فرمان نصب را دوباره اجرا کنید

SUMMARY

if [ -z "$DOMAIN" ]; then
  warn "بدون دامنه و HTTPS، اعلان‌های مرورگر (Web Push) کار نمی‌کنند."
  info "برای فعال‌کردنشان، دامنه را به IP سرور وصل کنید و دوباره اجرا کنید:"
  info "  curl -fsSL <آدرس نصب> | sudo bash -s -- --domain app.example.com --email you@example.com"
fi

if [ -n "$DOMAIN" ] && [ "${HTTPS_OK:-0}" != "1" ]; then
  warn "برنامه روی http://${DOMAIN} در دسترس است ولی HTTPS برقرار نشد؛ اعلان مرورگر تا آن زمان کار نمی‌کند."
fi

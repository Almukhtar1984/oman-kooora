#!/bin/bash
# ضبط حساب البريد الذي ترسل منه المنصة روابط «نسيت كلمة المرور».
#
#     bash deploy/new-server/set-mail.sh
#
# يسأل عن عنوان Gmail و«كلمة مرور التطبيق»، ويجرّب الدخول بهما، ثم يحفظهما في إعداد
# الـAPI على الخادم ويعيد تشغيله. إن رفضهما خادم البريد لا يتغيّر شيء.
# كلمة المرور لا تظهر أثناء الكتابة، ولا تُكتب في سجلّ ولا في سطر أوامر.
#
# لغير Gmail:  SMTP_HOST=smtp.example.com SMTP_PORT=587 bash deploy/new-server/set-mail.sh
set -euo pipefail

HOST="${OMK_HOST:-omkoora-om}"
API_DIR="${OMK_API_DIR:-/www/wwwroot/api}"
SMTP_HOST="${SMTP_HOST:-smtp.gmail.com}"
SMTP_PORT="${SMTP_PORT:-465}"

read -r -p "عنوان البريد المُرسِل: " SMTP_USER
read -r -s -p "كلمة مرور التطبيق (لا تظهر أثناء الكتابة): " SMTP_PASS
echo
SMTP_USER="$(printf '%s' "$SMTP_USER" | tr -d '[:space:]')"
# يعرضها Gmail أربع مجموعات بينها مسافات، والمسافات ليست منها.
[ "$SMTP_HOST" = smtp.gmail.com ] && SMTP_PASS="$(printf '%s' "$SMTP_PASS" | tr -d '[:space:]')"

[[ "$SMTP_USER" =~ ^[^[:space:]@\"\'\\]+@[A-Za-z0-9.-]+\.[A-Za-z]+$ ]] || { echo "عنوان البريد غير صحيح — لم يتغيّر شيء"; exit 1; }
[ -n "$SMTP_PASS" ] || { echo "كلمة المرور فارغة — لم يتغيّر شيء"; exit 1; }
case "$SMTP_PASS" in *[\"\'\\\`\$]*|*$'\n'*) echo "في كلمة المرور رمز لا يُحفظ بأمان (\" ' \\ \` \$) — أنشئ غيرها"; exit 1 ;; esac
[[ "$API_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || { echo "مسار الـAPI غير صحيح"; exit 1; }
[[ "$SMTP_HOST" =~ ^[A-Za-z0-9.-]+$ && "$SMTP_PORT" =~ ^[0-9]+$ ]] || { echo "خادم البريد غير صحيح"; exit 1; }

REMOTE=$(cat <<'EOS'
set -euo pipefail
cd "$1"
IFS= read -r SMTP_HOST; IFS= read -r SMTP_PORT; IFS= read -r SMTP_USER; IFS= read -r SMTP_PASS
export SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS
[ -f .env ] || { echo "لا يوجد ملف إعداد في $1 — لم يتغيّر شيء"; exit 1; }

echo "تجربة الدخول إلى $SMTP_HOST …"
node --input-type=module -e '
import { createRequire } from "node:module";
const nodemailer = createRequire(process.cwd() + "/package.json")("nodemailer");
const { SMTP_HOST: host, SMTP_PORT, SMTP_USER: user, SMTP_PASS: pass } = process.env;
const port = Number(SMTP_PORT);
try {
    await nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass }, connectionTimeout: 10000 }).verify();
} catch (e) {
    console.log("رفض خادم البريد الدخول:", e.code || "", e.responseCode || "");
    process.exit(1);
}' || { echo "لم يتغيّر شيء على الخادم"; exit 1; }

umask 077
tmp="$(mktemp .env.mail.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
grep -vE '^[[:space:]]*(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS)=' .env > "$tmp" || true
[ -z "$(tail -c1 "$tmp")" ] || echo >> "$tmp"
printf 'SMTP_HOST="%s"\nSMTP_PORT="%s"\nSMTP_USER="%s"\nSMTP_PASS="%s"\n' "$SMTP_HOST" "$SMTP_PORT" "$SMTP_USER" "$SMTP_PASS" >> "$tmp"
chown --reference=.env "$tmp"; chmod --reference=.env "$tmp"
mv "$tmp" .env
trap - EXIT

# القيم المصدَّرة هنا لا تصل إلى pm2: يقرأ التطبيق ملف .env عند تشغيله.
unset SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS
pm2 restart ApiPro > /dev/null
for i in $(seq 1 20); do
    curl -sf -X POST http://127.0.0.1:7000/graphql -H 'Content-Type: application/json' -d '{"query":"{__typename}"}' > /dev/null \
        && { echo "تم: البريد مضبوط والمنصة تعمل. جرّب «نسيت كلمة المرور» الآن."; exit 0; }
    sleep 2
done
echo "حُفظ الإعداد، لكن الـAPI لم يُجب بعد إعادة التشغيل — انظر: pm2 logs ApiPro"
exit 1
EOS
)

# النصّ يسافر base64 (بلا علامات اقتباس تنكسر في الطريق)، والبيانات على المدخل لا في الأمر.
CODE="$(printf '%s' "$REMOTE" | base64 | tr -d '\n')"
printf '%s\n%s\n%s\n%s\n' "$SMTP_HOST" "$SMTP_PORT" "$SMTP_USER" "$SMTP_PASS" \
    | ssh "$HOST" "bash -c \"\$(echo $CODE | base64 -d)\" set-mail '$API_DIR'"

#!/bin/bash
# Production deploy on the production server, installed as
# /usr/local/sbin/omk-deploy by push.sh on every run.
#
# The server holds no GitHub credential. push.sh, run from a developer machine,
# streams `git archive` of origin/main into /root/deploy/src/<rev>, then calls:
#
#     omk-deploy [--detach] SRC_DIR target...
#     targets: api club team super-admin player academy store stadium news
#
# For every run:
#   1. DB backup to /root/backups/db/predeploy, before anything changes.
#   2. Each Next app is built in <app>.staging, a copy of the live dir with its
#      .env files and node_modules, while the live app keeps serving. A failed
#      build leaves the live app untouched.
#   3. Swap: live -> <app>.prev, staging -> live, pm2 restart. If the app does
#      not answer, swap back and restart the previous build.
#   4. api: code rsync (uploads, private_uploads, logs, .env kept), npm install when the lock
#      changed, migrations via deploy/apply-migrations.sh, pm2 restart, health
#      check. The previous code is kept as a tarball for rollback.
# Targets run one after another: two Next builds at once exhaust 8 GB of RAM.
set -euo pipefail
# NB: each target runs as `deploy_x || status=1`, and bash turns errexit off
# inside a function called that way. So every step that matters below checks
# its own exit code and returns 1 — never rely on set -e inside them.

LOG_DIR=/var/log/omk-deploy
STATE_DIR=/root/deploy
WWW=/www/wwwroot

if [ "${1:-}" = "--detach" ]; then
    shift
    mkdir -p "$LOG_DIR"
    log_file="$LOG_DIR/$(date +%F_%H%M%S).log"
    # setsid + nohup: the deploy outlives the SSH session that started it.
    setsid nohup "$0" "$@" > "$log_file" 2>&1 < /dev/null &
    echo "LOG=$log_file"
    exit 0
fi

SRC="${1:?usage: omk-deploy [--detach] SRC_DIR target...}"; shift
[ "$#" -gt 0 ] || { echo "no targets"; exit 2; }
SRC="$(realpath "$SRC")"
REV="$(cat "$SRC/.rev" 2>/dev/null || echo unknown)"

exec 9> /run/omk-deploy.lock
flock -n 9 || { echo "another deploy is running"; exit 1; }

export NEXT_TELEMETRY_DISABLED=1
log() { printf '[%s] %s\n' "$(date +%T)" "$*"; }

backup_db() {
    local dir=/root/backups/db/predeploy out
    umask 077; mkdir -p "$dir"
    out="$dir/tomoh_$(date +%F_%H%M)_${REV:0:7}.sql.gz"
    log "DB backup -> $out"
    mysqldump --single-transaction --quick --routines --triggers --events --hex-blob \
        --default-character-set=utf8mb4 --set-gtid-purged=OFF tomoh | gzip -6 > "$out.tmp"
    mv "$out.tmp" "$out"
    ls -1t "$dir"/tomoh_*.sql.gz | tail -n +11 | xargs -r rm -f
    umask 022
}

# Fingerprint of the dependency manifests: npm install runs only when it moves.
deps_print() { cat "$1/package.json" "$1/package-lock.json" 2>/dev/null | sha256sum | cut -d' ' -f1; }

# The app answers on its port, and serves a JS chunk of the build it just made.
app_answers() {
    local port=$1 dir=$2 i chunk code
    for i in $(seq 1 60); do
        code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$port/" || true)
        case "$code" in 2??|3??) break ;; esac
        sleep 2
    done
    case "$code" in 2??|3??) ;; *) log "port $port answers $code"; return 1 ;; esac
    chunk=$(cd "$dir/.next/static/chunks" 2>/dev/null && ls -t | grep -E '^(main|webpack)-[a-f0-9]+\.js$' | head -1 || true)
    [ -z "$chunk" ] && return 0
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$port/_next/static/chunks/$chunk" || true)
    [ "$code" = 200 ] || { log "chunk $chunk answers $code"; return 1; }
}

deploy_next() { # name repo_path pm2_name port
    local name=$1 rel=$2 pm2name=$3 port=$4
    local live="$WWW/dashboard/$name" stage="$WWW/dashboard/$name.staging" prev="$WWW/dashboard/$name.prev"
    [ -d "$SRC/$rel" ] || { log "$name: $rel missing from the archive"; return 1; }
    [ -d "$live" ] || { log "$name: $live missing"; return 1; }

    log "$name: staging copy"
    rm -rf "${stage:?}"
    cp -a "$live" "$stage" || { log "$name: staging copy failed"; rm -rf "${stage:?}"; return 1; }
    local before; before=$(deps_print "$stage")
    rsync -a --delete --exclude='.env*' --exclude='node_modules' --exclude='.next' \
        "$SRC/$rel/" "$stage/" || { log "$name: rsync failed"; rm -rf "${stage:?}"; return 1; }
    cd "$stage" || return 1
    if [ "$before" != "$(deps_print "$stage")" ] || [ ! -d node_modules ]; then
        log "$name: npm install"
        if ! npm install --legacy-peer-deps --no-audit --no-fund > "/tmp/npm_$name.log" 2>&1; then
            log "$name: npm install FAILED — live app untouched"; tail -30 "/tmp/npm_$name.log"
            cd /; rm -rf "${stage:?}"; return 1
        fi
    fi
    log "$name: build"
    if ! npm run build > "/tmp/build_$name.log" 2>&1; then
        log "$name: BUILD FAILED — live app untouched"
        tail -40 "/tmp/build_$name.log"
        cd /; rm -rf "${stage:?}"
        return 1
    fi
    tail -5 "/tmp/build_$name.log"
    chown -R www:www "$stage"
    cd /

    log "$name: swap and restart"
    rm -rf "${prev:?}"
    mv "$live" "$prev" || { log "$name: swap failed"; return 1; }
    mv "$stage" "$live" || { mv "$prev" "$live"; log "$name: swap failed, live restored"; return 1; }
    pm2 restart "$pm2name" > /dev/null
    if app_answers "$port" "$live"; then
        log "$name: OK on $port ($REV)"
        return 0
    fi
    log "$name: new build does not answer — rolling back"
    rm -rf "${live:?}.failed"
    mv "$live" "$live.failed"
    mv "$prev" "$live"
    pm2 restart "$pm2name" > /dev/null
    app_answers "$port" "$live" && log "$name: previous build restored" || log "$name: ROLLBACK ALSO FAILED"
    return 1
}

deploy_api() {
    local live="$WWW/api" rel=omkoora-backend--main ts
    [ -d "$SRC/$rel" ] || { log "api: $rel missing from the archive"; return 1; }
    ts=$(date +%F_%H%M%S)
    mkdir -p "$STATE_DIR/rollback"
    log "api: rollback tarball"
    # private_uploads: صور التوقيع والختم (2026-12-09_signatures_stamps.sql) — لا تُنسخ
    # إلى أرشيف الرجوع، ولا يمحوها rsync --delete أدناه.
    tar -czf "$STATE_DIR/rollback/api_$ts.tgz" -C "$live" \
        --exclude=./node_modules --exclude=./uploads --exclude=./private_uploads --exclude=./images --exclude=./logs --exclude='./.env*' . \
        || { log "api: rollback tarball failed — nothing changed"; return 1; }
    ls -1t "$STATE_DIR"/rollback/api_*.tgz | tail -n +6 | xargs -r rm -f

    # Migrations first, from the new tree against the live .env: if one fails,
    # neither the code nor the process has changed yet.
    log "api: migrations"
    if ! ENV_FILE="$live/.env" NODE_ENV=production bash "$SRC/$rel/deploy/apply-migrations.sh"; then
        log "api: MIGRATION FAILED — code and process unchanged"; return 1
    fi
    local before; before=$(deps_print "$live")
    rsync -a --delete \
        --exclude='.env*' --exclude='node_modules' --exclude='logs' --exclude='uploads' --exclude='private_uploads' --exclude='images' \
        "$SRC/$rel/" "$live/" || { log "api: rsync failed — restore from $STATE_DIR/rollback/api_$ts.tgz"; return 1; }
    find "$live" \( -path "$live/uploads" -o -path "$live/private_uploads" \) -prune -o ! -user www -print0 | xargs -0 -r chown www:www
    cd "$live" || return 1
    if [ "$before" != "$(deps_print "$live")" ]; then
        log "api: npm install"
        if ! npm install --legacy-peer-deps --no-audit --no-fund > /tmp/npm_api.log 2>&1; then
            log "api: npm install FAILED — process not restarted"; tail -30 /tmp/npm_api.log; cd /; return 1
        fi
        chown -R www:www node_modules
    fi
    cd /
    pm2 restart ApiPro > /dev/null
    local i
    for i in $(seq 1 20); do
        if curl -sf -X POST http://127.0.0.1:7000/graphql -H 'Content-Type: application/json' \
            -d '{"query":"{__typename}"}' > /dev/null; then
            log "api: OK ($REV)"; return 0
        fi
        sleep 2
    done
    log "api: NOT ANSWERING after restart — check: pm2 logs ApiPro; code tarball: $STATE_DIR/rollback/api_$ts.tgz"
    return 1
}

# omkooora.com and news.omkooora.com: a static export served from landing/out.
deploy_news() {
    local live="$WWW/landing" stage="$WWW/landing.staging" prev="$WWW/landing.prev" rel=client/landing-page
    [ -d "$SRC/$rel" ] || { log "news: $rel missing from the archive"; return 1; }
    ls "$live"/.env.production > /dev/null 2>&1 \
        || { log "news: $live/.env.production missing — copy the landing env files first"; return 1; }
    rm -rf "${stage:?}"
    cp -a "$live" "$stage" || { log "news: staging copy failed"; rm -rf "${stage:?}"; return 1; }
    local before; before=$(deps_print "$stage")
    rsync -a --delete --exclude='.env*' --exclude='node_modules' --exclude='.next' --exclude='out' \
        "$SRC/$rel/" "$stage/" || { log "news: rsync failed"; rm -rf "${stage:?}"; return 1; }
    cd "$stage" || return 1
    if [ "$before" != "$(deps_print "$stage")" ] || [ ! -d node_modules ]; then
        log "news: npm install"
        if ! npm install --legacy-peer-deps --no-audit --no-fund > /tmp/npm_news.log 2>&1; then
            log "news: npm install FAILED — live site untouched"; tail -30 /tmp/npm_news.log
            cd /; rm -rf "${stage:?}"; return 1
        fi
    fi
    log "news: build"
    if ! npm run build > /tmp/build_news.log 2>&1 || [ ! -f out/index.html ]; then
        log "news: BUILD FAILED — live site untouched"; tail -40 /tmp/build_news.log
        cd /; rm -rf "${stage:?}"; return 1
    fi
    chown -R www:www "$stage"; cd /
    rm -rf "${prev:?}"
    mv "$live" "$prev" || { log "news: swap failed"; return 1; }
    mv "$stage" "$live" || { mv "$prev" "$live"; log "news: swap failed, live restored"; return 1; }
    log "news: OK ($REV)"
}

log "deploy $REV: $*"
backup_db
status=0
for target in "$@"; do
    case "$target" in
        api)         deploy_api || status=1 ;;
        club)        deploy_next club        client/omkoora-club--main    club        3001 || status=1 ;;
        team)        deploy_next team        client/omkoora-team--main    team        3002 || status=1 ;;
        super-admin) deploy_next super-admin client/super-admin           super-admin 3003 || status=1 ;;
        player)      deploy_next player      client/plyer                 player      3004 || status=1 ;;
        academy)     deploy_next academy     client/omkoora-academy--main AcademyApp  3055 || status=1 ;;
        store)       deploy_next store       client/omkoora-store--main   StoreApp    3062 || status=1 ;;
        stadium)     deploy_next stadium     client/omkoora-stadium--main StadiumApp  3070 || status=1 ;;
        news)        deploy_news || status=1 ;;
        *) log "unknown target: $target"; status=1 ;;
    esac
done
# Keep the last three source trees.
ls -1dt "$STATE_DIR"/src/*/ 2>/dev/null | tail -n +4 | xargs -r rm -rf
log "DEPLOY_EXIT=$status"
exit "$status"

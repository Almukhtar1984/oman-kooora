#!/bin/bash
# Deploy origin/main to the production server from a developer machine.
#
#     deploy/new-server/push.sh team club          # detached; prints the log path
#     deploy/new-server/push.sh --wait api team    # and follow the log to the end
#
# targets: api club team super-admin player academy store stadium news
#
# Only origin/main is deployed — never the local working tree or a local
# commit — so what runs in production is always what GitHub holds. The server
# needs no GitHub access: the code arrives as `git archive` over SSH, and the
# server-side half (omk-deploy.sh) is installed from the same archive.
set -euo pipefail

HOST="${OMK_HOST:-omkoora-om}"
WAIT=0
[ "${1:-}" = "--wait" ] && { WAIT=1; shift; }
[ "$#" -gt 0 ] || { sed -n '2,10p' "$0"; exit 2; }

paths=(deploy/new-server)
for target in "$@"; do
    case "$target" in
        api)         paths+=(omkoora-backend--main) ;;
        club)        paths+=(client/omkoora-club--main) ;;
        team)        paths+=(client/omkoora-team--main) ;;
        super-admin) paths+=(client/super-admin) ;;
        player)      paths+=(client/plyer) ;;
        academy)     paths+=(client/omkoora-academy--main) ;;
        store)       paths+=(client/omkoora-store--main) ;;
        stadium)     paths+=(client/omkoora-stadium--main) ;;
        news)        paths+=(client/landing-page) ;;
        *) echo "unknown target: $target"; exit 2 ;;
    esac
done

cd "$(git rev-parse --show-toplevel)"
git fetch -q origin main
REV="$(git rev-parse origin/main)"
echo "deploying origin/main $(git log -1 --format='%h %s' "$REV")"
echo "targets: $*"

SRC="/root/deploy/src/$REV"
git archive --format=tar "$REV" "${paths[@]}" | ssh "$HOST" "
    set -e
    rm -rf '$SRC.tmp' && mkdir -p '$SRC.tmp'
    tar -x -C '$SRC.tmp'
    echo '$REV' > '$SRC.tmp/.rev'
    rm -rf '$SRC' && mv '$SRC.tmp' '$SRC'
    install -m 755 '$SRC/deploy/new-server/omk-deploy.sh' /usr/local/sbin/omk-deploy
"
out="$(ssh "$HOST" "omk-deploy --detach '$SRC' $*")"
echo "$out"
LOG="${out#LOG=}"

if [ "$WAIT" = 1 ]; then
    # Follow until the script prints its exit line.
    ssh "$HOST" "tail -n +1 -f '$LOG' | sed '/DEPLOY_EXIT=/q'"
fi

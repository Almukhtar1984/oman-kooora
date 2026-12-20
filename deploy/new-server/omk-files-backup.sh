#!/bin/bash
# Daily backup of the people's files (uploads, private_uploads, images). The
# database has its own job, omk-db-backup.sh; before this one nothing copied
# the files.
#
# Installed on the server as /usr/local/sbin/omk-files-backup.sh, run by
# /etc/cron.d/omkoora-files-backup.
#
# Each run makes /root/backups/files/<date>/, a complete tree that can be read
# or copied back as it is. Files unchanged since the previous run are hard links
# to it, so a day costs only what was added that day. Live files are never
# linked, so editing or deleting one does not touch any backup.
#
# Restore one file:  cp -p /root/backups/files/<date>/uploads/<name> /www/wwwroot/api/uploads/
#   a document (ID card, form, attachment, receipt) lives in private_uploads/files/<name>; copies made
#   before scripts/secure-private-files.mjs ran have it in uploads/ — restore it to private_uploads/files/.
# Restore all:       rsync -a /root/backups/files/<date>/uploads/ /www/wwwroot/api/uploads/
#
# This is on the SAME disk as the site: it covers deletion and software
# mistakes, not the loss of the server. That needs a copy elsewhere.
set -euo pipefail

SRC=/www/wwwroot/api
DEST=/root/backups/files
KEEP=30            # daily copies
MIN_FREE_GB=15     # stop before the disk is full: the site needs it more

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }

umask 077
mkdir -p "$DEST"
exec 9> "$DEST/.lock"
flock -n 9 || { log "another run is in progress"; exit 1; }

free_gb=$(df -BG --output=avail "$DEST" | tail -1 | tr -dc '0-9')
[ "$free_gb" -ge "$MIN_FREE_GB" ] || { log "FAILED: only ${free_gb}G free"; exit 1; }

today=$(date +%F)
prev=$(find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' ! -name "$today" | sort | tail -1)
work="$DEST/.partial"
mkdir -p "$work"    # kept when a run is cut short, so the next one continues it

for d in uploads private_uploads images; do
    [ -d "$SRC/$d" ] || continue
    link=()
    [ -n "$prev" ] && [ -d "$prev/$d" ] && link=(--link-dest="$prev/$d")
    rc=0
    nice -n 19 ionice -c 3 rsync -a --delete ${link[@]+"${link[@]}"} "$SRC/$d/" "$work/$d/" || rc=$?
    # 24: a file vanished while being read — normal on a live site.
    [ "$rc" -eq 0 ] || [ "$rc" -eq 24 ] || { log "FAILED: rsync $d exit $rc"; exit 1; }
done

count=$(find "$work" -type f | wc -l)
before=0
[ -n "$prev" ] && before=$(find "$prev" -type f | wc -l)

rm -rf "${DEST:?}/$today"
mv "$work" "$DEST/$today"

# A sudden large drop means something deleted the files: say so in the log and
# prune nothing today. The full copies before it stay for KEEP days.
if [ "$before" -gt 0 ] && [ $((count * 100)) -lt $((before * 90)) ]; then
    log "WARNING: $count files, was $before — old copies NOT pruned"
    exit 2
fi

find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort -r | tail -n +$((KEEP + 1)) |
    while read -r old; do rm -rf "${old:?}"; done

log "OK $today: $count files (was $before), $(du -sh "$DEST" | cut -f1) in all copies, ${free_gb}G was free"

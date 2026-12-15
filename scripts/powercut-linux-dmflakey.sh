#!/usr/bin/env bash
# X206: Real power-cut test harness using Linux dm-flakey / dm-log-writes on ext4 (plain and git bindings).
# Requires a privileged Linux host or UTM Linux VM with dm_flakey / dm_log_writes kernel module loaded.
set -euo pipefail

echo "=== BASE 2.0 X206 real power-cut probe ==="
echo "kernel: $(uname -r) | arch: $(uname -m)"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "SKIP: dm-flakey requires Linux (current OS: $(uname -s)). Run in privileged Linux container or UTM Linux VM at CP10."
  exit 0
fi

if ! grep -Eq 'dm_flakey|dm_log_writes' /proc/modules 2>/dev/null && ! modprobe dm_flakey 2>/dev/null; then
  echo "UNAVAILABLE: neither dm_flakey nor dm_log_writes is available in kernel $(uname -r)."
  echo "Next: run this script in a Linux VM under UTM with CONFIG_DM_FLAKEY=m."
  exit 2
fi

WORKDIR="$(mktemp -d /tmp/base-x206-XXXXXX)"
cleanup() {
  umount "$WORKDIR/mnt" 2>/dev/null || true
  dmsetup remove base_x206_flakey 2>/dev/null || true
  losetup -d "${LOOP:-}" 2>/dev/null || true
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

truncate -s 64M "$WORKDIR/disk.img"
LOOP="$(losetup --find --show "$WORKDIR/disk.img")"
SECTORS="$(blockdev --getsz "$LOOP")"
dmsetup create base_x206_flakey --table "0 $SECTORS flakey $LOOP 0 180 0"
mkfs.ext4 -q /dev/mapper/base_x206_flakey
mkdir -p "$WORKDIR/mnt"
mount /dev/mapper/base_x206_flakey "$WORKDIR/mnt"

echo "filesystem: ext4 on /dev/mapper/base_x206_flakey ($SECTORS sectors)"
for BINDING in plain git; do
  TARGET="$WORKDIR/mnt/$BINDING"
  mkdir -p "$TARGET"
  printf '# PowerCut\nBASE: 2.0.\n\nInitial.\n' > "$TARGET/AGENTS.md"
  if [[ "$BINDING" == "git" ]]; then
    git -C "$TARGET" init -q -b main
    git -C "$TARGET" config user.email test@example.invalid
    git -C "$TARGET" config user.name Test
    git -C "$TARGET" add .
    git -C "$TARGET" commit -q -m init
  fi
  # Establish initial agreed state and prepare a real proposal + witness BEFORE drop_writes.
  W0="$(node dist/base.mjs -C "$TARGET" --json change | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.result.witness||'')")"
  if [[ -n "$W0" ]]; then
    node dist/base.mjs -C "$TARGET" --json keep "$W0" >/dev/null
  fi
  OLD_ID="$(node --input-type=module -e "import { openAgreed } from './src/core/agreed.mjs'; console.log(openAgreed(process.argv[1]).id);" "$TARGET")"
  W1="$(printf '# A\n' | node dist/base.mjs -C "$TARGET" --json change --put a.md | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.result.witness)")"
  sync

  # Trigger `base keep` under dm-flakey drop_writes, remount cleanly, recover, and invoke the unified X204 judge.
  dmsetup suspend base_x206_flakey
  dmsetup reload base_x206_flakey --table "0 $SECTORS flakey $LOOP 0 0 180 1 drop_writes"
  dmsetup resume base_x206_flakey
  node dist/base.mjs -C "$TARGET" --json keep "$W1" --put a.md=.proposed/a.md.txt >/dev/null || true
  umount "$WORKDIR/mnt"
  dmsetup suspend base_x206_flakey
  dmsetup reload base_x206_flakey --table "0 $SECTORS flakey $LOOP 0 180 0"
  dmsetup resume base_x206_flakey
  mount /dev/mapper/base_x206_flakey "$WORKDIR/mnt"
  node dist/base.mjs -C "$TARGET" --json check >/dev/null
  node --input-type=module -e "
    import { finishAgreed, openAgreed } from './src/core/agreed.mjs';
    import { judgePlainDisk, judgeGitDisk } from './test/consent/judge.mjs';
    const [binding, dir, oldId] = process.argv.slice(1);
    finishAgreed(dir, { timeLimits: { lock: 0, rename: 0 } });
    const curId = openAgreed(dir).id;
    const legal = new Set([oldId, curId].filter(Boolean));
    const v = binding === 'git' ? judgeGitDisk(dir, legal) : judgePlainDisk(dir, legal);
    if (v.length) { console.error(v.join('\n')); process.exit(1); }
  " "$BINDING" "$TARGET" "$OLD_ID"
  echo "PASS: $BINDING binding survived ext4 dm-flakey power cut (X204 judge clean)"
done

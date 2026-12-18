#!/usr/bin/env bash
# A development container on Hangar for the heavy steps (install, build,
# check, Playwright), so the machine you edit on stays light. See
# "Developing on Hangar" in CONTRIBUTING.md.
#
#   scripts/hangar-dev.sh create <name>     container dev-<name> + disk dev-<name>
#   scripts/hangar-dev.sh sync <name>       copy this worktree's tracked files in
#   scripts/hangar-dev.sh run <name> <cmd>  sync, then run <cmd> in the copy
#   scripts/hangar-dev.sh shell <name>      an interactive shell in the copy
#   scripts/hangar-dev.sh renew <name>      push the expiry another week out
#   scripts/hangar-dev.sh remove <name>     delete the container and its disk
#
# The container and its disk expire a week after create or renew (annotation
# holodori.net/expires-at); the orchestrator then deletes them, so a forgotten
# one does not stay.
set -euo pipefail

project=${HANGAR_PROJECT:?set HANGAR_PROJECT to the Hangar project}
image=mcr.microsoft.com/playwright:v1.66.0-noble
node_version=24.24.0
cmd=${1:-}
name=${2:-}
[[ -n $cmd && -n $name ]] || {
  sed -n '6,11p' "$0"
  exit 2
}
ct=dev-$name
root=$(git rev-parse --show-toplevel)
hangar() { command hangar -p "$project" "$@"; }
in_ct() { hangar exec ct "$ct" -- "$@"; }

# The disk and the container, expiring a week from now.
apply() {
  local expires
  expires=$(date -u -d '+7 days' +%Y-%m-%dT%H:%M:%SZ)
  hangar apply -f - <<EOF
apiVersion: storage.hangarlab.cloud/v1alpha1
kind: Disk
metadata:
  name: $ct
  project: $project
  annotations: {holodori.net/expires-at: "$expires"}
spec: {size: 20Gi}
---
apiVersion: compute.hangarlab.cloud/v1alpha1
kind: Container
metadata:
  name: $ct
  project: $project
  annotations: {holodori.net/expires-at: "$expires"}
spec:
  image: $image
  command: [sleep, infinity]
  # Shared memory: 2 GiB reserved, the rest borrowed from the tenant pool,
  # so dev work never squeezes garage or pipeline jobs (which reserve all
  # their memory).
  resources: {cpu: "4", memory: 8Gi, memoryReserved: 2Gi, disk: 8Gi}
  restartPolicy: RESTART_POLICY_ALWAYS
  volumes:
    - {source: $ct, target: /cache, type: volume}
EOF
}

case $cmd in
  create)
    apply
    until in_ct true 2>/dev/null; do sleep 5; done
    # zip, unzip and python3 for the contract and assets tests.
    in_ct sh -c 'command -v zipinfo >/dev/null && command -v python3 >/dev/null || {
      apt-get update -qq && apt-get install -y -qq zip unzip python3 >/dev/null; }'
    # Node from .nvmrc's major line, with Corepack; the pnpm store and
    # Node live on the disk, so they survive container restarts.
    in_ct sh -c "test -x /cache/node/bin/node || {
      mkdir -p /cache/node &&
      curl -fsSL https://nodejs.org/dist/v$node_version/node-v$node_version-linux-\$(uname -m | sed \"s/x86_64/x64/;s/aarch64/arm64/\").tar.gz |
        tar -xz --strip-components=1 -C /cache/node; }
      /cache/node/bin/corepack enable --install-directory /cache/node/bin"
    # The GitHub Packages read token for install, written straight into the
    # container's npmrc; it is never printed or kept in the container spec.
    printf '//npm.pkg.github.com/:_authToken=%s\n' "$(gh auth token)" |
      hangar exec -i ct "$ct" -- sh -c 'umask 077; cat > /root/.npmrc'
    echo "created $ct"
    ;;
  sync)
    # Tracked and untracked (not ignored) files; node_modules and build
    # output stay in the container between syncs.
    (cd "$root" && git ls-files -z --cached --others --exclude-standard |
      tar --null --ignore-failed-read -T - -cf -) |
      hangar exec -i ct "$ct" -- sh -c 'mkdir -p /work/src && tar -C /work/src -xf -'
    ;;
  run)
    shift 2
    "$0" sync "$name"
    in_ct env PATH="/cache/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
      COREPACK_HOME=/cache/corepack npm_config_store_dir=/cache/pnpm-store CI=1 \
      sh -c "cd /work/src && $*"
    ;;
  shell)
    hangar exec -i -t ct "$ct" -- env PATH="/cache/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
      COREPACK_HOME=/cache/corepack npm_config_store_dir=/cache/pnpm-store \
      sh -c 'cd /work/src && exec bash'
    ;;
  renew)
    apply
    echo "renewed $ct"
    ;;
  remove)
    hangar delete ct "$ct"
    hangar delete dk "$ct"
    ;;
  *)
    echo "unknown command: $cmd" >&2
    exit 2
    ;;
esac

#!/usr/bin/env bash
# Writes one commit's image tags into a checkout of the GitOps repository and
# pushes it: pin-image-tags.sh <gitops dir> <source dir> <commit>
#
# Runs can finish out of order, so a commit that is an ancestor of the one
# already deployed is refused instead of rolling the deployment back. The
# source directory needs the full history for that comparison.
set -euo pipefail

gitops=$1
source=$2
sha=$3
# The tools' job images (contract, assets) are not pinned here: the
# orchestrator image is built on the contract image of tools.sha, and `hd probe`
# inside it names the tools' job images with that commit. The tools image the
# GitOps repository runs itself (the egress proxy) follows tools.sha below.
services=(account api game-gateway web render orchestrator)
tools_sha=$(cat "$source/tools.sha")

branch=$(git -C "$gitops" rev-parse --abbrev-ref HEAD)

for attempt in 1 2 3; do
  # Start every attempt from the remote state: another deploy may have landed.
  git -C "$gitops" fetch --quiet origin "$branch"
  git -C "$gitops" reset --quiet --hard FETCH_HEAD

  for svc in "${services[@]}"; do
    # Services without manifests in the GitOps repo yet are skipped.
    [ -d "$gitops/apps/holodori/$svc" ] || continue
    deployed=$(grep -ohE "ghcr.io/holodori-net/holodori-${svc}:[0-9a-f]{40}" "$gitops/apps/holodori/$svc"/*.yaml | sed 's/.*://' | sort -u)
    for old in $deployed; do
      [ "$old" != "$sha" ] || continue
      # Exit 1 means "not an ancestor"; anything else (an unknown commit) is
      # no reason to hold a deploy back.
      if git -C "$source" merge-base --is-ancestor "$sha" "$old" 2>/dev/null; then
        echo "Not deploying ${sha::7}: ${svc} already runs the newer ${old::7}."
        exit 0
      fi
    done
  done

  for svc in "${services[@]}"; do
    [ -d "$gitops/apps/holodori/$svc" ] || continue
    sed -i -E "s#(ghcr.io/holodori-net/holodori-${svc}):[0-9a-f]{40}#\1:${sha}#" "$gitops/apps/holodori/$svc"/*.yaml
    # The orchestrator starts Hangar jobs from the same commit's images.
    sed -i -E "s#(name: IMAGE_TAG, value: ')[0-9a-f]{40}#\1${sha}#" "$gitops/apps/holodori/$svc"/*.yaml
  done

  if [ -d "$gitops/apps/holodori/tools" ]; then
    sed -i -E "s#(ghcr.io/holodori-net/holodori-tools):[0-9a-f]{40}#\1:${tools_sha}#" "$gitops/apps/holodori/tools"/*.yaml
  fi

  if git -C "$gitops" diff --quiet; then
    echo "${sha::7} is already deployed."
    exit 0
  fi
  git -C "$gitops" commit --quiet --all --message "holodori: deploy ${sha::7}"
  if git -C "$gitops" push --quiet origin "HEAD:$branch"; then
    echo "Deployed ${sha::7}."
    exit 0
  fi
  sleep 5
done
echo "Could not push the deploy commit for ${sha::7}." >&2
exit 1

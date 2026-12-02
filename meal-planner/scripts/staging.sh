#!/bin/zsh
# Staging: a second copy of the app for trying ideas before members see them.
#   Live:    ~/Projects/claude-1/meal-planner          branch claude/clever-pasteur-y0c0lp  port 3000  https://<host>/
#   Staging: ~/Projects/claude-1-staging/meal-planner  branch meal-planner-staging         port 3001  https://<host>:8443/
# Staging has its own data (data/ in the staging folder, no email or Google keys, so it can't email anyone),
# its own sign-in cookie, and a purple STAGING tag. Sign in there with the owner password.
#
#   scripts/staging.sh restart   restart the staging server (only needed after server changes)
#   scripts/staging.sh sync      bring staging up to date with live (after a fix went straight to live)
#   scripts/staging.sh ship      put what's on staging live: merge into the live branch, push, restart live
#   scripts/staging.sh status    what staging has that live doesn't
set -e
LIVE=~/Projects/claude-1; STAGE=~/Projects/claude-1-staging
LIVE_BRANCH=claude/clever-pasteur-y0c0lp; STAGE_BRANCH=meal-planner-staging
kick() { launchctl kickstart -k gui/$(id -u)/$1; }
case "$1" in
  restart) kick com.matthew.mealplanner-staging ;;
  sync)    git -C $STAGE merge --no-edit $LIVE_BRANCH && kick com.matthew.mealplanner-staging ;;
  status)  git -C $STAGE log --oneline $LIVE_BRANCH..$STAGE_BRANCH ;;
  ship)
    [[ -z "$(git -C $STAGE status --porcelain)" ]] || { echo "Staging has uncommitted changes; commit them first."; exit 1; }
    git -C $LIVE merge --ff-only $STAGE_BRANCH || git -C $LIVE merge --no-edit $STAGE_BRANCH
    git -C $LIVE push
    kick com.matthew.mealplanner ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac

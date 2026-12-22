#!/usr/bin/env bash
# PreToolUse guard, scoped to the persona-reviewer subagent (see its frontmatter).
# Hard limits: file writes only under <project>/.review/ or the job's tmp; no git or in-place edits via Bash.
# Hooks run even under --dangerously-skip-permissions, so this holds where permission rules do not.
in=$(cat)
tool=$(jq -r '.tool_name' <<<"$in")
root=${CLAUDE_PROJECT_DIR:-$(jq -r '.cwd' <<<"$in")}

# Prints the absolute, canonical form of path $1: `.` and `..` removed and symlinks resolved, also when
# the file or its parent folders don't exist yet. Returns non-zero when it can't.
canon() {
  local p=$1 rest='' part parts
  [ -n "$p" ] || return 1
  case $p in /*) ;; *) p=$PWD/$p ;; esac
  realpath -m -- "$p" 2>/dev/null && return # GNU (Linux, the sandbox)
  # BSD realpath (macOS) resolves only existing paths: resolve the deepest existing folder, then add
  # the rest by text (nothing there exists, so it holds no symlinks). A dangling symlink fails here.
  until [ -e "$p" ] || [ -L "$p" ]; do
    rest=${p##*/}${rest:+/$rest}
    p=${p%/*}
    [ -n "$p" ] || p=/
  done
  p=$(realpath "$p" 2>/dev/null) || return 1
  IFS=/ read -ra parts <<<"$rest"
  for part in "${parts[@]}"; do
    case $part in
      '' | .) ;;
      ..) p=${p%/*} && [ -n "$p" ] || p=/ ;;
      *) p=${p%/}/$part ;;
    esac
  done
  printf '%s\n' "$p"
}
case $tool in
  Write | Edit | MultiEdit | NotebookEdit)
    f=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$in")
    if f=$(canon "$f") && r=$(canon "$root"); then
      case $f in "$r"/.review/*) exit 0 ;; esac
      if [ -n "${CLAUDE_JOB_DIR:-}" ] && j=$(canon "$CLAUDE_JOB_DIR"); then
        case $f in "$j"/*) exit 0 ;; esac
      fi
    fi
    echo "BLOCKED: the reviewer writes only under $root/.review/ (tried $f). Report the symptom instead." >&2
    exit 2
    ;;
  Bash)
    c=$(jq -r '.tool_input.command // empty' <<<"$in")
    if grep -qE '(^|[;&|(`[:space:]])git[[:space:]]+(add|commit|checkout|switch|restore|reset|stash|apply|am|rebase|merge|cherry-pick|push|clean|rm|mv)([[:space:]]|$)|(^|[[:space:]])(sed|perl)[[:space:]]+(-[a-zA-Z]*i|--in-place)' <<<"$c"; then
      echo 'BLOCKED: the reviewer must not change the repository. Report the symptom instead.' >&2
      exit 2
    fi
    ;;
esac
exit 0

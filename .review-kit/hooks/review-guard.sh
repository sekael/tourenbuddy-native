#!/usr/bin/env bash
# PreToolUse guard, scoped to the persona-reviewer subagent (see its frontmatter).
# Hard limits: file writes only under <project>/.review/ or the job's tmp; no git or in-place edits via Bash.
# Hooks run even under --dangerously-skip-permissions, so this holds where permission rules do not.
in=$(cat)
tool=$(jq -r '.tool_name' <<<"$in")
root=${CLAUDE_PROJECT_DIR:-$(jq -r '.cwd' <<<"$in")}
case $tool in
  Write | Edit | MultiEdit | NotebookEdit)
    f=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$in")
    f=$(realpath -m -- "$f")
    case $f in
      "$root"/.review/* | "${CLAUDE_JOB_DIR:-/nonexistent}"/*) exit 0 ;;
    esac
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

//! The board plugin's `PreToolUse` hook (docs/specs/ai-v2.md section 2): the one safety rule of a run that cannot wait
//! for the model to behave. It refuses a `git push --force` to the main branch and a recursive `rm` outside the run's
//! folder (its worktree), and nothing else.
//!
//! The CLI hands the hook the tool call as JSON on stdin. The hook denies by printing the JSON a PreToolUse hook
//! answers with (`permissionDecision: deny` and a reason, which Claude Code shows the model; it carries on with something
//! else) and exits 0. It does not use exit code 2, so a script that fails to parse can never block a tool. Every other
//! outcome, including any error of the script itself, prints nothing and is not a refusal. The run's folder arrives in
//! `KANBAN_WORKTREE`, set by `launch.prepare` next to the run token.
//!
//! The shell script uses only `sed`, `grep`, `tr` and `git`, which exist on macOS and Linux; Windows runs the same rules in
//! PowerShell. Both read a command the way a person reads it, not as a shell does: a `rm` hidden behind `$(...)` or a
//! variable is not seen (the deny rules in `--settings` and the worktree are the other layers).

/// The shell script of the hook (`hook_guard.POSIX`), as it is written to the plugin.
pub const POSIX: &str = r####"#!/bin/sh
# Refuses `git push --force` to the main branch and a recursive `rm` outside the run's folder (AI v2). A refusal is
# the JSON a PreToolUse hook answers with, on exit 0; every other outcome, errors included, is silent exit 0: this
# never stops a run by itself.
input=$(cat 2>/dev/null) || exit 0
case "$input" in *'"Bash"'*) ;; *) exit 0 ;; esac
cmd=$(printf '%s' "$input" | sed -nE 's/.*"command"[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)".*/\1/p' | head -n 1 \
  | sed -e 's/\\\\\\n/ /g' -e 's/\\"/"/g' -e 's/\\n/;/g' -e 's/\\t/ /g' -e 's/\\\\/\\/g')
[ -n "$cmd" ] || exit 0
wt="${KANBAN_WORKTREE:-}"
wt2=""
branch=""
if [ -n "$wt" ]; then
  wt2=$(cd "$wt" 2>/dev/null && pwd -P)
  branch=$(git -C "$wt" symbolic-ref --short HEAD 2>/dev/null)
fi

# one `rm` command line: prints why it must be refused, or nothing
check_rm() {
  rec=0
  args=""
  for t in "$@"; do
    case "$t" in
      --recursive) rec=1 ;;
      --*) ;;
      -*) case "$t" in *r* | *R*) rec=1 ;; esac ;;
      *) args="$args $t" ;;
    esac
  done
  [ "$rec" = 1 ] || return 0
  for t in $args; do
    t=$(printf '%s' "$t" | tr -d "\"'")
    case "/$t/" in
      */../*) echo "rm -r of $t, which leaves the run's folder"; return 0 ;;
    esac
    case "$t" in
      "~"* | '$'*) echo "rm -r of $t, which is outside the run's folder"; return 0 ;;
      /*)
        [ -n "$wt" ] || continue
        case "$t" in
          "$wt" | "$wt"/* | "$wt2" | "$wt2"/*) ;;
          *) echo "rm -r of $t, which is outside the run's folder"; return 0 ;;
        esac
        ;;
    esac
  done
}

base="${KANBAN_BASE_BRANCH:-}"

# the branch checked out where a command runs: the folder `-C` names, else this one, else the run's worktree
branch_of() {
  here=$(git -C "${1:-.}" symbolic-ref --short HEAD 2>/dev/null)
  if [ -z "$here" ] && [ -z "$1" ]; then here="$branch"; fi
  printf '%s' "$here"
}

# whether a `git push` command line has the base branch of the run's release among what it pushes to
pushes_base() {
  seen=0
  n=0
  git=0
  dir=""
  while [ $# -gt 0 ]; do
    t=$(printf '%s' "$1" | tr -d "\"'()\$\`")
    shift
    if [ "$seen" = 0 ]; then
      # `push` counts only as the command of git itself, after git's own options
      if [ "$git" = 0 ]; then
        case "$t" in git | */git) git=1 ;; esac
        continue
      fi
      case "$t" in
        -C)
          if [ $# -gt 0 ]; then
            to=$(printf '%s' "$1" | tr -d "\"'()")
            case "$to" in /*) dir="$to" ;; *) dir="${dir:+$dir/}$to" ;; esac
            shift
          fi
          ;;
        --git-dir=*) dir="${t#*=}" ;;
        --git-dir) [ $# -gt 0 ] && dir="$1" && shift ;;
        -c | --work-tree | --namespace) [ $# -gt 0 ] && shift ;;
        -*) ;;
        push) seen=1 ;;
        # `sudo -u git git push`: the second word is git itself
        git | */git) ;;
        *) return 1 ;;
      esac
      continue
    fi
    case "$t" in
      --all | --mirror | --branches | : | +:) return 0 ;;
      -o | --push-option | --receive-pack | --exec) [ $# -gt 0 ] && shift; continue ;;
      -* | '#'*) continue ;;
      *'>'*)
        # a bare `>` or `2>` takes the next word as its file
        case "$t" in *'>') [ $# -gt 0 ] && shift ;; esac
        t="${t%%>*}"
        case "$t" in '' | [0-9]) continue ;; esac
        ;;
    esac
    n=$((n + 1))
    [ "$n" = 1 ] && continue
    dst="${t#+}"
    case "$dst" in *:*) dst="${dst##*:}" ;; esac
    dst="${dst#refs/}"
    dst="${dst#heads/}"
    case "$dst" in HEAD | @) dst=$(branch_of "$dir") ;; esac
    # a pattern such as refs/heads/* takes the base branch with it
    # shellcheck disable=SC2254
    case "$base" in $dst) return 0 ;; esac
  done
  [ "$seen" = 1 ] && [ "$n" -le 1 ] && [ "$(branch_of "$dir")" = "$base" ] && return 0
  return 1
}

# whether `gh api` is asked to merge a pull request: that route merges on a PUT and only answers on a GET
merges_by_api() {
  put=0
  route=0
  for w in "$@"; do
    case "$w" in
      [Pp][Uu][Tt] | -X[Pp][Uu][Tt] | --method=[Pp][Uu][Tt]) put=1 ;;
      *pulls/*/merge) route=1 ;;
    esac
  done
  [ "$put" = 1 ] && [ "$route" = 1 ]
}

# whether the words are a `gh pr merge`: the pull request that Go opens is for a person to merge
merges_pr() {
  # what only leads to the command: shell words, `sudo`, `env`, `timeout 60` and settings of variables
  while [ $# -gt 0 ]; do
    case "$1" in
      sudo | env | command | exec | nohup | time | timeout | then | do | else | elif | if | while | until | '!' | '{' | -* | *=* | [0-9]*) shift ;;
      *) break ;;
    esac
  done
  case "${1:-}" in gh | */gh) shift ;; *) return 1 ;; esac
  pr=0
  while [ $# -gt 0 ]; do
    case "$1" in
      -R | --repo) shift ;;
      -*) ;;
      api) [ "$pr" = 0 ] && { merges_by_api "$@"; return; }; return 1 ;;
      pr) [ "$pr" = 1 ] && return 1; pr=1 ;;
      merge) [ "$pr" = 1 ]; return ;;
      *) return 1 ;;
    esac
    [ $# -gt 0 ] && shift
  done
  return 1
}

# one command line (split at ; & |): prints why it must be refused, or nothing
check_line() {
  line="$1"
  set -f
  # shellcheck disable=SC2086
  set -- $line
  [ "$1" = sudo ] && shift
  if [ -n "$base" ]; then
    # what a shell started with -c runs is looked at as a command of its own
    inner=$(printf '%s' "$line" | sed -E "s/(^|[[:space:]\/])((ba|da|z)?sh([[:space:]]+-[a-zA-Z]+)*[[:space:]]+-[a-zA-Z]*c|eval)[[:space:]]+[\"']/\1/")
    if printf '%s' "$inner" | grep -Eq '(^|[[:space:](/`])git[[:space:]].*push([[:space:])>`"'\'']|$)'; then
      # shellcheck disable=SC2086
      if (set -- $inner; pushes_base "$@"); then
        echo "git push to $base, the base branch of this release: only a person joins a release into it"
        return 0
      fi
    fi
  fi
  if printf '%s' "$line" | grep -Eq '(^|[[:space:](])git[[:space:]].*push([[:space:])]|$)'; then
    if printf '%s' "$line" | grep -Eq '(^|[[:space:]])(--force([[:space:]=]|$)|--force-with-lease|-[a-zA-Z]*f[a-zA-Z]*([[:space:]]|$)|\+[^[:space:]])'; then
      if printf '%s' "$line" | grep -Eq '(^|[[:space:]:/+])(main|master)([[:space:]]|$)' || [ "$branch" = main ] || [ "$branch" = master ]; then
        echo "git push --force to the main branch"
        return 0
      fi
    fi
  fi
  if [ "$1" = rm ]; then
    shift
    check_rm "$@"
  fi
}

# The same command read as a shell reads it, for the base branch only: quotes keep their words together, a comment
# ends at its line, a redirect takes its file, and what `sh -c`, `eval` or `$(...)` runs is read too. It only adds
# refusals to those of the lines above. Each command is printed on a line, its words apart by \037.
words() {
  awk '
  function word() { if (have) { if (skip) skip = 0; else w[++n] = cur } cur = ""; have = 0 }
  function command(   i, line, c) {
    word(); skip = 0
    if (n) {
      line = w[1]
      for (i = 2; i <= n; i++) line = line "\037" w[i]
      gsub(/\n/, " ", line); print line
      for (i = 1; i < n; i++) {
        c = w[i]; sub(/.*\//, "", c)
        if (c == "eval") queue[++last] = w[i + 1]
        if (c ~ /^(ba|da|z)?sh$|^su$/) for (; i < n; i++) if (w[i] ~ /^-[a-zA-Z]*c$/) { queue[++last] = w[i + 1]; break }
      }
    }
    n = 0
  }
  function inner(text, from,   i, c, deep) {
    deep = 1
    for (i = from; i <= length(text); i++) {
      c = substr(text, i, 1)
      if (c == "(") deep++
      if (c == ")" && --deep == 0) break
    }
    queue[++last] = substr(text, from, i - from)
    return i
  }
  function read(text,   i, c, d, j) {
    for (i = 1; i <= length(text); i++) {
      c = substr(text, i, 1)
      if (c == "\\") { i++; d = substr(text, i, 1); if (d != "\n") { cur = cur d; have = 1 } }
      else if (c == q) { j = index(substr(text, i + 1), q); if (!j) j = length(text); cur = cur substr(text, i + 1, j - 1); have = 1; i += j }
      else if (c == "\"") {
        have = 1
        for (i++; i <= length(text); i++) {
          d = substr(text, i, 1)
          if (d == "\"") break
          if (d == "\\") { i++; d = substr(text, i, 1) }
          else if (d == "$" && substr(text, i + 1, 1) == "(") { i = inner(text, i + 2); continue }
          else if (d == "`") { j = index(substr(text, i + 1), "`"); if (j) { queue[++last] = substr(text, i + 1, j - 1); i += j; continue } }
          cur = cur d
        }
      }
      else if (c == " " || c == "\t") word()
      else if (c == "#" && !have) { while (i < length(text) && substr(text, i + 1, 1) != "\n") i++ }
      else if (c == ">" || c == "<") { if (cur ~ /^[0-9]$/) { cur = ""; have = 0 } word(); skip = 1; while (substr(text, i + 1, 1) ~ /[>&<]/) i++ }
      else if (c == "(" || c == ")") { command(); print c }
      else if (c == ";" || c == "&" || c == "|" || c == "\n" || c == "`") command()
      else { cur = cur c; have = 1 }
    }
    command()
  }
  { all = all (NR > 1 ? "\n" : "") $0 }
  END { q = sprintf("%c", 39); queue[last = 1] = all; for (at = 1; at <= last; at++) read(queue[at]) }
  '
}

# The command without the text of its heredocs, where a quote or a bracket opens nothing for a shell.
no_heredocs() {
  awk '
  end != "" { t = $0; if (dash) sub(/^[ \t]+/, "", t); if (t == end) end = ""; next }
  { print }
  match($0, /<<-?[ \t]*["\047\\]?[A-Za-z_][A-Za-z0-9_]*/) {
    end = substr($0, RSTART + 2, RLENGTH - 2); dash = sub(/^-/, "", end); gsub(/[ \t"\047\\]/, "", end) }
  '
}

# prints why a command of the run of a release must be refused, or nothing
check_words() {
  unit=$(printf '\037')
  stack=""
  words | while IFS= read -r one; do
    case "$one" in
      "(") stack="$(pwd)$unit$stack"; continue ;;
      ")") [ -n "$stack" ] && cd "${stack%%$unit*}" && stack="${stack#*$unit}"; continue ;;
    esac
    set -f
    IFS=$unit
    # shellcheck disable=SC2086
    set -- $one
    unset IFS
    case "$1" in
      cd | pushd)
        to="${2:-}"
        case "$to" in "~"*) to="${HOME}${to#?}" ;; esac
        # the one variable known here is the run's own folder; a folder named by another, or one that cannot be
        # read, leaves the one before. `cd` must print nothing here: what this function prints refuses the command
        case "$to" in
          '$KANBAN_WORKTREE'*) to="$wt${to#'$KANBAN_WORKTREE'}" ;;
          '${KANBAN_WORKTREE}'*) to="$wt${to#'${KANBAN_WORKTREE}'}" ;;
        esac
        case "$to" in
          *'$'*) ;;
          ?*) cd "$to" >/dev/null 2>&1 ;;
        esac
        continue
        ;;
    esac
    if merges_pr "$@"; then
      echo "gh pr merge: only a person joins a release into $base"
      break
    fi
    case "$one" in
      *git*push*)
        if pushes_base "$@"; then
          echo "git push to $base, the base branch of this release: only a person joins a release into it"
          break
        fi
        ;;
    esac
  done
}

reason=$(printf '%s\n' "$cmd" | tr ';&|' '\n\n\n' | while IFS= read -r one; do
  why=$(check_line "$one")
  if [ -n "$why" ]; then
    echo "$why"
    break
  fi
done 2>/dev/null)
if [ -z "$reason" ] && [ -n "$base" ]; then
  case "$cmd" in
    *git*push* | *gh*merge*)
      # line breaks stay line breaks here, so that a comment ends where it ends
      whole=$(printf '%s' "$input" | sed -nE 's/.*"command"[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)".*/\1/p' | head -n 1 \
        | awk '{ gsub(/\\\\/, "\001"); gsub(/\\n/, "\n"); gsub(/\\t/, " "); gsub(/\\"/, "\""); gsub(/\001/, "\\"); print }')
      reason=$(printf '%s\n' "$whole" | check_words 2>/dev/null)
      # read once more without the heredocs, so that a stray quote in one hides nothing that follows
      [ -n "$reason" ] || reason=$(printf '%s\n' "$whole" | no_heredocs | check_words 2>/dev/null)
      ;;
  esac
fi
if [ -n "$reason" ]; then
  reason=$(printf '%s' "$reason" | tr -d '"\\')
  printf '%s\n' "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"Refused by the board: $reason. Work inside the ticket's folder and leave the main branch's history alone.\"}}"
fi
exit 0
"####;

/// The PowerShell script of the hook (`hook_guard.POWERSHELL`), as it is written to the plugin.
pub const POWERSHELL: &str = r####"# Refuses `git push --force` to the main branch and a recursive delete outside the run's folder (AI v2). A refusal is
# the JSON a PreToolUse hook answers with, on exit 0; every other outcome, errors included, is silent exit 0.
try {
  $raw = [Console]::In.ReadToEnd()
  $call = $raw | ConvertFrom-Json
  if ($call.tool_name -notin @('Bash', 'PowerShell')) { exit 0 }
  $cmd = [string]$call.tool_input.command
  if (-not $cmd) { exit 0 }
  $wt = $env:KANBAN_WORKTREE
  $wtFull = $null
  $branch = ''
  if ($wt -and (Test-Path -LiteralPath $wt)) {
    $wtFull = [System.IO.Path]::GetFullPath($wt).TrimEnd('\')
    $branch = (& git -C $wt symbolic-ref --short HEAD 2>$null)
  }
  $reason = $null
  # a line ending in a backslash or a backtick goes on in the next one
  $joined = $cmd -replace '[\\`]\r?\n', ' '
  foreach ($line in ($joined -split '[;&|\r\n]+')) {
    $line = $line.Trim()
    if (-not $line) { continue }
    $inner = $line -replace '(^|[\s/\\])((ba|da|z)?sh(\s+-[a-zA-Z]+)*\s+-[a-zA-Z]*c|eval)\s+["'']', '$1'
    if ($inner -match '(^|\s|\(|/|\\|`)git(\.exe)?\s.*push(\s|\)|>|`|"|''|$)') {
      $base = [string]$env:KANBAN_BASE_BRANCH
      if ($base) {
        $seen = $false; $n = 0; $git = $false; $hit = $false; $skip = $false; $dir = ''; $atDir = $false
        foreach ($raw1 in ($inner -split '\s+')) {
          $t = $raw1 -replace '["''()$`]', ''
          if ($atDir) { $atDir = $false; $dir = $t; continue }
          if ($skip) { $skip = $false; continue }
          if (-not $seen) {
            if (-not $git) { $git = $t -match '(^|[\\/])git(\.exe)?$' }
            elseif ($t -ceq '-C') { $atDir = $true }
            elseif ($t -cin @('-c', '--git-dir', '--work-tree', '--namespace')) { $skip = $true }
            elseif ($t -eq 'push') { $seen = $true }
            elseif ($t -notmatch '^-' -and $t -notmatch '(^|[\\/])git(\.exe)?$') { break }
            continue
          }
          if ($t -in @('--all', '--mirror', '--branches', ':', '+:')) { $hit = $true; continue }
          if ($t -in @('-o', '--push-option', '--receive-pack', '--exec')) { $skip = $true; continue }
          if ($t -match '^-|^#') { continue }
          $t = $t -replace '>.*$', ''
          if ($t -match '^\d?$') { continue }
          $n++
          if ($n -eq 1) { continue }
          $dst = ($t -replace '^\+', '') -replace '^.*:', '' -replace '^(refs/)?heads/', ''
          if ($dst -in @('HEAD', '@')) { $dst = if ($dir) { & git -C $dir symbolic-ref --short HEAD 2>$null } else { & git symbolic-ref --short HEAD 2>$null } }
          # a pattern such as refs/heads/* takes the base branch with it
          if ($dst -and $base -clike $dst) { $hit = $true }
        }
        $here = if ($dir) { & git -C $dir symbolic-ref --short HEAD 2>$null } else { & git symbolic-ref --short HEAD 2>$null }
        if (-not $here -and -not $dir) { $here = $branch }
        if ($seen -and $n -le 1 -and $here -ceq $base) { $hit = $true }
        if ($hit) { $reason = "git push to $base, the base branch of this release: only a person joins a release into it"; break }
      }
      $forced = $line -match '(^|\s)(--force(\s|=|$)|--force-with-lease|-[a-zA-Z]*f[a-zA-Z]*(\s|$)|\+\S)'
      $main = ($line -match '(^|[\s:/+])(main|master)(\s|$)') -or ($branch -in @('main', 'master'))
      if ($forced -and $main) { $reason = 'git push --force to the main branch'; break }
    }
    if ($env:KANBAN_BASE_BRANCH) {
      # the pull request that Go opens is for a person to merge
      $gh = '(^|[{(])\s*((sudo|env|timeout\s+\S+)\s+|\w+=\S*\s+)*(\S*[/\\])?gh(\.exe)?\s+((-R|--repo)\s+\S+\s+)?'
      $byPr = $line -match ($gh + 'pr\s+((-R|--repo)\s+\S+\s+|-\S+\s+)*merge(\s|$)')
      $byApi = $line -match ($gh + 'api\s') -and $line -match 'pulls/[^/\s]+/merge' -and $line -match '(-X\s*|--method[=\s]\s*)PUT'
      if ($byPr -or $byApi) { $reason = "gh pr merge: only a person joins a release into $($env:KANBAN_BASE_BRANCH)"; break }
    }
    $tokens = $line -split '\s+'
    if ($tokens[0] -eq 'sudo' -and $tokens.Count -gt 1) { $tokens = $tokens[1..($tokens.Count - 1)] }
    if ($tokens[0] -in @('rm', 'rmdir', 'rd', 'del', 'erase', 'ri', 'Remove-Item') -and $wtFull) {
      $rec = $false
      $paths = @()
      foreach ($t in $tokens[1..($tokens.Count - 1)]) {
        if ($t -match '^(--recursive|-[a-zA-Z]*[rR][a-zA-Z]*|/[sS]|-Recurse)$') { $rec = $true }
        elseif ($t -match '^(-|/[a-zA-Z]$)') { }
        elseif ($t) { $paths += $t.Trim('"', "'") }
      }
      if ($rec) {
        foreach ($p in $paths) {
          if ($p -match '^[~$]') { $reason = "recursive delete of $p, which is outside the run's folder"; break }
          $q = $p -replace '^/([a-zA-Z])/', '$1:\'
          $full = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($wtFull, $q))
          if (-not ($full -eq $wtFull -or $full.StartsWith($wtFull + '\', [System.StringComparison]::OrdinalIgnoreCase))) {
            $reason = "recursive delete of $p, which is outside the run's folder"; break
          }
        }
        if ($reason) { break }
      }
    }
  }
  if ($reason) {
    $msg = "Refused by the board: $reason. Work inside the ticket's folder and leave the main branch's history alone."
    @{ hookSpecificOutput = @{ hookEventName = 'PreToolUse'; permissionDecision = 'deny'; permissionDecisionReason = $msg } } | ConvertTo-Json -Compress -Depth 4
  }
} catch { }
exit 0
"####;

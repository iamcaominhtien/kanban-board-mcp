//! The PreToolUse hook of a run of a release refuses every push to the release's base branch (issue #498).

// Unix only: it runs the hook with `sh`.
#![cfg(unix)]

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use kb_ai::hook_guard;
use serde_json::json;

/// What the hook prints for a shell command run in `dir`.
fn said(script: &Path, dir: &Path, base: Option<&str>, command: &str) -> String {
    let mut hook = Command::new("sh");
    hook.arg(script).env_clear().env("PATH", std::env::var("PATH").unwrap_or_default()).current_dir(dir);
    hook.env("KANBAN_WORKTREE", dir);
    if let Some(base) = base {
        hook.env("KANBAN_BASE_BRANCH", base);
    }
    let mut child = hook.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("sh");
    let payload = json!({"tool_name": "Bash", "tool_input": {"command": command}}).to_string();
    child.stdin.take().expect("stdin").write_all(payload.as_bytes()).expect("payload");
    let out = child.wait_with_output().expect("run");
    String::from_utf8_lossy(&out.stdout).into_owned()
}

#[test]
fn test_a_release_run_pushes_to_every_branch_but_the_base() {
    let work = tempfile::tempdir().expect("folder");
    let script = work.path().join("guard.sh");
    std::fs::write(&script, hook_guard::POSIX).expect("script");
    let repo = |name: &str, branch: &str| {
        let dir = work.path().join(name);
        let ok = Command::new("git").args(["init", "-q", "-b", branch]).arg(&dir).status().expect("git").success();
        assert!(ok, "git init");
        dir
    };
    let (ticket, on_main) = (repo("ticket", "ai/KAN-207-x"), repo("base", "main"));
    repo("with space", "main");

    let refused = [
        "git push origin HEAD:main",
        "git push origin main",
        "git push -u origin HEAD:refs/heads/main",
        "git push origin +HEAD:main",
        "git push origin :main",
        "git -C . push origin main",
        "cd . && git push origin main",
        "git push --all origin",
        "git push --mirror origin",
        "(cd . && git push origin HEAD:main)",
        "(git push origin main)",
        "git push \\\n  origin HEAD:main",
        "git push origin heads/main",
        "git push origin :",
        "/usr/bin/git push origin main",
        "git push origin main>log",
        "git push origin refs/heads/*:refs/heads/*",
        "bash -c \"git push origin main\"",
        "sh -c 'git push origin main'",
        "echo $(git push origin main)",
        "eval \"git push origin main\"",
        "`git push origin main`",
        "bash -x -ec 'git push origin main'",
        "sudo -u git git push origin main",
        "git -c user.name=\"A B\" push origin main",
        "cd ../base && git push",
        "cd ../base; git push origin HEAD",
        "x=$(git push origin main)",
        "out=\"$(git push origin main 2>&1)\"",
        "git -C \"../with space\" push",
        "git --git-dir=../base/.git push",
        "git -C .. -C base push",
        "bash -e -c \"git push origin main\"",
        "su -c \"git push origin main\" nobody",
        "\\git push origin main",
        "\"/usr/bin/git\" push origin main",
        "git push origin main<in",
        "# don't wait\ngit push origin main",
        // a `cd` through a variable nobody knows leaves the folder as it was
        "cd ../base && cd \"$PWD/sub\" && git push",
        "cd ../base && git pull && cd $PWD && git push",
        // the pull request Go opens into the base branch is merged by a person
        "gh pr merge 12 --merge",
        "cd . && gh pr merge 12 --squash --delete-branch",
        "bash -c \"gh pr merge 12\"",
        "GH_TOKEN=x /usr/bin/gh -R o/r pr merge 12",
        "gh pr -R o/r merge 12",
        "env GH_TOKEN=x gh pr merge 12",
        "timeout 60 gh pr merge 12",
        "if true; then gh pr merge 12; fi",
        "gh api -X PUT repos/o/r/pulls/1/merge",
        // a quote or a bracket in the text of a heredoc opens nothing: what comes after it is still read
        "gh pr create --body-file - <<'EOF'\nIt doesn't wait.\nEOF\ngh pr merge 12 --auto",
        "cat > /tmp/b.md <<EOF\nit doesn't\nEOF\ngh pr merge 12 --squash",
        "git commit -F - <<-EOF\n\tfix: don't wait\n\tEOF\ngh pr merge 12",
        "gh pr create --body \"$(cat <<EOF\nit isn't done (yet\nEOF\n)\" && gh pr merge 12 --auto",
    ];
    for command in refused {
        let out = said(&script, &ticket, Some("main"), command);
        assert!(out.contains("\"permissionDecision\":\"deny\"") && out.contains("main"), "{command}: {out}");
    }
    for command in ["git push", "git push origin", "git push origin HEAD"] {
        assert!(said(&script, &on_main, Some("main"), command).contains("deny"), "{command} on main");
    }
    // the owner's own checkout, on the base branch, named from the run's worktree
    for command in ["git -C ../base push", "git -C ../base push origin HEAD"] {
        assert!(said(&script, &ticket, Some("main"), command).contains("deny"), "{command}");
    }
    assert!(said(&script, &ticket, Some("develop"), "git push origin develop").contains("develop"));
    let allowed = [
        "git push origin ai/KAN-207-x",
        "git push",
        "git push origin release/5.12",
        "git push origin main-fix",
        "git push origin feature/main",
        "git commit -m \"push to main\"",
        "git commit -m \"then run gh pr merge\"",
        "gh pr view 12",
        "git commit -m \"fix; gh pr merge later\"",
        "gh api repos/o/r/pulls/1/merge",
        "gh pr comment 12 --body \"merge\"",
        "gh pr create --base main --head release/5.12",
        "git stash push -m main",
        "git push 2>errors.log",
        "git push origin ai/x > main",
        "git push origin ai/x 2> main",
        "mkdir -p sub && cd sub; cd - && git push -u origin HEAD",
        "cd ../base && git pull; cd \"$KANBAN_WORKTREE\" && git push",
        "cd ../base && git status; cd ${KANBAN_WORKTREE} && git push",
        "git push origin > push.log",
        "git push # publish the work",
        "(cd ../base && git status); git push",
        "git commit -m \"note: git push origin main is refused\"",
    ];
    for command in allowed {
        assert_eq!(said(&script, &ticket, Some("main"), command), "", "{command}");
    }
    // outside a release only what was refused before is
    assert_eq!(said(&script, &ticket, None, "git push origin HEAD:main"), "");
}

/// How many `{` are still open where `needle` stands, leaving out those in strings and comments.
fn depth_at(script: &str, needle: &str) -> isize {
    let before = &script[..script.find(needle).expect(needle)];
    let mut depth = 0;
    for line in before.lines().filter(|line| !line.trim_start().starts_with('#')) {
        let mut quote = None;
        for c in line.chars() {
            match (quote, c) {
                (None, '\'' | '"') => quote = Some(c),
                (None, '{') => depth += 1,
                (None, '}') => depth -= 1,
                (Some(q), c) if q == c => quote = None,
                _ => {}
            }
        }
    }
    depth
}

#[test]
fn test_the_powershell_guard_looks_for_a_pull_request_merge_on_every_line() {
    // a `gh pr merge` line has no `git push`: the check must not sit inside the block of the push
    let script = hook_guard::POWERSHELL;
    assert_eq!(depth_at(script, "$gh = "), depth_at(script, "$tokens = $line") + 1);
}

/// Runs the PowerShell script where PowerShell is installed (the Linux runners of CI have it).
#[test]
fn test_the_powershell_guard_refuses_to_merge_a_pull_request() {
    let found = Command::new("pwsh").args(["-NoProfile", "-Command", "exit 0"]).status();
    if !found.is_ok_and(|status| status.success()) {
        eprintln!("SKIPPED: pwsh is not installed");
        return;
    }
    let work = tempfile::tempdir().expect("folder");
    let script = work.path().join("guard.ps1");
    std::fs::write(&script, hook_guard::POWERSHELL).expect("script");
    let said = |command: &str| {
        let mut hook = Command::new("pwsh");
        hook.args(["-NoProfile", "-File"])
            .arg(&script)
            .env("KANBAN_BASE_BRANCH", "main")
            .env("KANBAN_WORKTREE", work.path());
        let mut child = hook.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("pwsh");
        let payload = json!({"tool_name": "PowerShell", "tool_input": {"command": command}}).to_string();
        child.stdin.take().expect("stdin").write_all(payload.as_bytes()).expect("payload");
        String::from_utf8_lossy(&child.wait_with_output().expect("run").stdout).into_owned()
    };
    for command in ["gh pr merge 12", "gh pr -R o/r merge 12", "gh api -X PUT repos/o/r/pulls/1/merge"] {
        assert!(said(command).contains("deny"), "{command}");
    }
    for command in ["gh pr view 12", "gh pr create --base main --head x", "gh api repos/o/r/pulls/1/merge"] {
        assert_eq!(said(command), "", "{command}");
    }
}

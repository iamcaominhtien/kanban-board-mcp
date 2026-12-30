//! What the board may commit by itself and hand over. A file git already follows is committed as it is; a new one
//! only when it is plainly source or docs. Everything else stays in the folder, for the run or a person to decide: what
//! goes into a commit stays in the history and is pushed with it, also after a later commit deleted the file. For the
//! same reason the commits of a branch are read before it joins a release or goes out.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use kb_db::entities::ai_worktree;
use serde::{Deserialize, Serialize};

use super::{Error, git, git_try};
use crate::checks::changes;

/// How a work-log note of this module begins. The note is the board's: it does not count as a word of the team.
pub(crate) const BOARD_NOTE: &str = "**Kept out of git**";
/// The most files a sentence names.
const MOST_NAMED: usize = 8;
/// The most paths one git command is given.
const AT_ONCE: usize = 100;

/// The largest text file the board commits by itself.
pub(crate) const MOST_TEXT: u64 = 1024 * 1024;
/// The largest picture or font the board commits by itself.
const MOST_PICTURE: u64 = 512 * 1024;
/// More new pictures and fonts than this at once are not a change somebody wrote.
const MOST_PICTURES: usize = 30;
/// The same for new files of any kind.
const MOST_FILES: usize = 500;

/// Why the board does not commit a new file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Held {
    /// A key, a password, cookies or login data, by its name or by what it says.
    Secret,
    /// In the profile of a browser.
    Profile,
    /// A dependency, a build result or a cache.
    Built,
    /// Too large.
    Large,
    /// A binary file that is no small picture or font.
    Binary,
    /// Neither source nor docs by its name.
    Unknown,
    /// A link to a place outside the folder.
    Link,
    /// A git repository of its own.
    Repository,
    /// Too many new files at once.
    Many,
}

impl Held {
    /// The reason, in a few words.
    pub(crate) fn words(self) -> &'static str {
        match self {
            Held::Secret => "a secret or a login",
            Held::Profile => "a browser profile",
            Held::Built => "a build result or a cache",
            Held::Large => "very large",
            Held::Binary => "a binary file",
            Held::Unknown => "not plainly source or docs",
            Held::Link => "a link out of the folder",
            Held::Repository => "a repository inside the folder",
            Held::Many => "one of very many new files",
        }
    }
}

/// A person's word that a file of a ticket's commits, held back from going out, is fine: for what it said when they
/// looked.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Fine {
    /// Relative to the repository, with `/`.
    pub(crate) path: String,
    /// The blobs the commits gave it, sorted.
    pub(crate) blobs: Vec<String>,
}

/// A file that is not in git yet.
#[derive(Debug, Default)]
pub(crate) struct NewFile {
    /// Relative to the folder, with `/`.
    pub(crate) path: String,
    /// In bytes.
    pub(crate) size: u64,
    /// The content; left empty for a file over [`MOST_TEXT`], which is held whatever it says.
    pub(crate) content: Vec<u8>,
    /// Where it points, when it is a link.
    pub(crate) link: Option<String>,
}

const BUILT: [&str; 11] =
    ["node_modules", "target", "dist", "build", ".cache", "__pycache__", ".venv", "venv", ".next", ".nuxt", "coverage"];
/// A folder that holds two of these is a browser's.
const PROFILE_MARKS: [&str; 9] = [
    "local state",
    "cookies",
    "login data",
    "web data",
    "preferences",
    "prefs.js",
    "cookies.sqlite",
    "places.sqlite",
    "key4.db",
];
/// Folders whose files are never somebody's work, also in the commits a run made itself.
const NEVER: [&str; 3] = ["node_modules", "__pycache__", ".venv"];
/// Folders of tools that are moved aside without a question, like a browser's profile.
const CACHES: [&str; 3] = [".cache", ".next", ".nuxt"];
/// Endings of files no browser puts at the top of its profile.
const WRITTEN: [&str; 12] = ["ts", "tsx", "py", "rs", "go", "java", "kt", "rb", "cs", "php", "swift", "md"];
/// Endings of a file that holds keys and nothing else.
const KEY_STORES: [&str; 4] = ["p12", "pfx", "jks", "keystore"];

const SOURCE: [&str; 127] = [
    "adoc",
    "asm",
    "astro",
    "bash",
    "bat",
    "c",
    "cc",
    "cfg",
    "cjs",
    "clj",
    "cmake",
    "cmd",
    "conf",
    "cpp",
    "cs",
    "csproj",
    "css",
    "csv",
    "cxx",
    "dart",
    "editorconfig",
    "elm",
    "erl",
    "ex",
    "exs",
    "fish",
    "go",
    "golden",
    "gradle",
    "graphql",
    "h",
    "hcl",
    "hpp",
    "hs",
    "htm",
    "html",
    "ini",
    "ipynb",
    "java",
    "jl",
    "js",
    "json",
    "json5",
    "jsonc",
    "jsx",
    "kt",
    "kts",
    "less",
    "lock",
    "lua",
    "m",
    "md",
    "mdx",
    "mjs",
    "mk",
    "ml",
    "mli",
    "mm",
    "mod",
    "nim",
    "nix",
    "php",
    "pl",
    "plist",
    "properties",
    "proto",
    "ps1",
    "py",
    "r",
    "rb",
    "rs",
    "rst",
    "sass",
    "scala",
    "scss",
    "sh",
    "snap",
    "sol",
    "sql",
    "sum",
    "svelte",
    "svg",
    "swift",
    "tf",
    "toml",
    "ts",
    "tsx",
    "txt",
    "vue",
    "xml",
    "yaml",
    "yml",
    "bazel",
    "cu",
    "ejs",
    "fs",
    "hbs",
    "j2",
    "patch",
    "po",
    "prisma",
    "sln",
    "tpl",
    "vb",
    "zig",
    "cshtml",
    "cts",
    "erb",
    "feature",
    "glsl",
    "gql",
    "hh",
    "jsonl",
    "mts",
    "pbxproj",
    "pug",
    "storyboard",
    "tsv",
    "twig",
    "wgsl",
    "in",
    "liquid",
    "mustache",
    "pyi",
    "razor",
    "styl",
    "tex",
];
const PICTURE: [&str; 11] = ["avif", "bmp", "eot", "gif", "ico", "jpeg", "jpg", "otf", "png", "ttf", "webp"];
const WEB_FONT: [&str; 2] = ["woff", "woff2"];
/// Files that are source by their whole name, in small letters.
const NAMES: [&str; 50] = [
    ".babelrc",
    ".dockerignore",
    ".editorconfig",
    ".env.example",
    ".env.sample",
    ".env.template",
    ".eslintignore",
    ".eslintrc",
    ".gitattributes",
    ".gitignore",
    ".gitkeep",
    ".npmignore",
    ".npmrc",
    ".nvmrc",
    ".stylelintrc",
    ".prettierignore",
    ".prettierrc",
    "brewfile",
    "changelog",
    "codeowners",
    "dockerfile",
    "gemfile",
    "go.work",
    "jenkinsfile",
    "justfile",
    "license",
    "makefile",
    "procfile",
    "rakefile",
    "readme",
    ".gitmodules",
    ".python-version",
    ".tool-versions",
    "containerfile",
    "gradlew",
    "pre-commit",
    ".browserslistrc",
    ".clang-format",
    ".env.dist",
    ".flake8",
    ".yarnrc",
    "authors",
    "commit-msg",
    "copying",
    "license-apache",
    "license-mit",
    "notice",
    "pre-push",
    "py.typed",
    "version",
];

/// Whether the name is one that only a secret or a login has.
fn sure_secret_name(name: &str) -> bool {
    let env = matches!(name, ".env" | ".env.local" | ".env.prod" | "prod.env")
        || (name.starts_with(".env.") && name.ends_with(".local"));
    let ext = name.rsplit_once('.').map_or("", |(_, ext)| ext);
    let store = KEY_STORES.contains(&ext) && name != "debug.keystore";
    let kept = [
        "id_rsa",
        "id_ed25519",
        "id_ecdsa",
        "id_dsa",
        "login data",
        "web data",
        "cookies",
        "cookies.sqlite",
        "cookies.txt",
        ".netrc",
        ".htpasswd",
    ];
    env || store || kept.contains(&name) || name.starts_with("client_secret")
}

/// Whether the name alone says that a new file may hold a secret or a login.
fn secret_name(name: &str) -> bool {
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    let env = (name == ".env" || name.starts_with(".env.") || ext == "env") && !NAMES.contains(&name);
    let key = ["pem", "key", "ppk", "cookies"].contains(&ext) || KEY_STORES.contains(&ext);
    let stored = ["json", "yaml", "yml", "toml", "txt", "ini", "sqlite", "db", ""].contains(&ext)
        && (["credentials", "secrets", "secret", "cookies"].contains(&stem) || stem.starts_with("service-account"));
    env || key || stored || sure_secret_name(name) || name == ".pypirc"
}

/// A pattern written in the code.
fn pattern(text: &str) -> regex::bytes::Regex {
    regex::bytes::Regex::new(text).expect("a pattern written in the code compiles")
}

/// Whether `path`, in small letters, is a file a project keeps its passwords in, when it keeps them in one.
fn settings_of_secrets(path: &str) -> bool {
    let name = leaf(path);
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    let env = (name.starts_with(".env.") || ext == "env") && !NAMES.contains(&name);
    let kept =
        ["json", "yaml", "yml", "toml", "ini"].contains(&ext) && ["credentials", "secrets", "secret"].contains(&stem);
    // words of a screen are labels, not passwords
    let words = path.split('/').any(|part| ["locales", "locale", "i18n", "lang", "messages"].contains(&part));
    (env || kept) && !words
}

/// What the name of a setting says its value is.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Key {
    Password,
    OtherSecret,
    Plain,
}

fn key_of(name: &str) -> Key {
    // a name that ends like this says where or how long, not the secret itself
    const ABOUT: [&str; 20] = [
        "name", "url", "uri", "path", "file", "dir", "length", "expiry", "expires", "ttl", "required", "enabled",
        "type", "endpoint", "header", "field", "prefix", "minutes", "seconds", "days",
    ];
    const OTHER: [&str; 7] = ["secret", "token", "apikey", "privatekey", "accesskey", "appkey", "encryptionkey"];
    let name = name.to_ascii_lowercase();
    if ABOUT.iter().any(|end| name.ends_with(end)) {
        return Key::Plain;
    }
    let joined: String = name.chars().filter(char::is_ascii_alphanumeric).collect();
    let word = name.split(['_', '.', '-']).any(|part| part == "pass" || part == "pwd");
    if word || joined.contains("password") || joined.contains("passwd") {
        Key::Password
    } else if OTHER.iter().any(|other| joined.contains(other)) {
        Key::OtherSecret
    } else {
        Key::Plain
    }
}

/// Whether `value` is one a person set for real: not read from elsewhere, encrypted or left to be filled in.
fn real_value(value: &[u8]) -> bool {
    const ELSEWHERE: [&str; 6] = ["$", "{", "<", "enc[", "!", "*"];
    const TO_FILL: [&str; 8] = ["your", "changeme", "change_me", "change-me", "example", "xxx", "dummy", "replace"];
    let lower = String::from_utf8_lossy(value).to_ascii_lowercase();
    // an address without a login is no secret
    let page = (lower.starts_with("http://") || lower.starts_with("https://")) && !lower.contains('@');
    value.len() > 3
        && !page
        && !["true", "false", "null", "none"].contains(&lower.as_str())
        && !ELSEWHERE.iter().chain(&TO_FILL).any(|start| lower.starts_with(start))
}

/// Whether a line gives a password, a token or a key a value of its own: not a name of a variable to read it from.
fn assigns_secret(content: &[u8]) -> bool {
    static LINE: std::sync::LazyLock<regex::bytes::Regex> = std::sync::LazyLock::new(|| {
        pattern(r#"(?m)(?:^|[{,])\s*(?:export\s+)?["']?([\w.\-]+)["']?\s*[:=]\s*["']?([^\s"',]+)"#)
    });
    static LOGIN: std::sync::LazyLock<regex::bytes::Regex> =
        std::sync::LazyLock::new(|| pattern(r#"://[^/\s:@"']*:([^@\s/"']+)@"#));
    let in_an_address = LOGIN.captures_iter(content).any(|found| real_value(&found[1]));
    in_an_address
        || LINE.captures_iter(content).any(|found| {
            let kind = key_of(&String::from_utf8_lossy(&found[1]));
            let value = &found[2];
            // digits alone are a count beside a token, and a password beside a password
            let count = kind == Key::OtherSecret && value.iter().all(u8::is_ascii_digit);
            kind != Key::Plain && !count && real_value(value)
        })
}

/// Whether the text holds a key of a known service, or a login; `path` is the file's, in small letters.
fn says_secret(path: &str, content: &[u8]) -> bool {
    let name = leaf(path);
    use std::sync::LazyLock;
    static TOKEN: LazyLock<regex::bytes::Regex> = LazyLock::new(|| {
        pattern(concat!(
            r"\b(sk-(ant|proj)-[A-Za-z0-9_\-]{20,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|",
            r"AKIA[0-9A-Z]{16}|xox[baprs]-[0-9]{6,}-[A-Za-z0-9\-]{10,}|AIza[0-9A-Za-z_\-]{35}|",
            r"(sk|rk)_live_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_\-]{20})",
            r#"|"refresh_token"\s*:\s*"[^"]{20,}""#
        ))
    });
    static KEY: LazyLock<regex::bytes::Regex> =
        LazyLock::new(|| pattern(r"-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----"));
    // a browser's saved login, as a test tool writes it
    static COOKIE: LazyLock<regex::bytes::Regex> = LazyLock::new(|| pattern(r#""httpOnly"\s*:\s*(true|false)"#));
    static NPM: LazyLock<regex::bytes::Regex> =
        LazyLock::new(|| pattern(r"(?m)^\s*//\S+:_(authToken|auth|password)\s*=\s*[^$\s]"));
    // the keys a service prints in its own docs end in EXAMPLE
    let token = TOKEN.find_iter(content).any(|found| !found.as_bytes().ends_with(b"EXAMPLE"));
    token
        || KEY.is_match(content)
        || (name.ends_with(".json") && COOKIE.is_match(content))
        || (name == ".npmrc" && NPM.is_match(content))
        || (settings_of_secrets(path) && assigns_secret(content))
}

/// What [`says_secret`] may find, loosely: git picks the files to look into by it.
const MAY_SAY: &str = concat!(
    "sk-(ant|proj)-|gh[pousr]_|github_pat_|AKIA|xox[baprs]-|AIza|_live_|glpat-|refresh_token|PRIVATE KEY|",
    "\"httpOnly\"|:_(authToken|auth|password)"
);

/// What the folder's last commit holds already.
#[derive(Debug, Default)]
struct Followed {
    /// The endings of its files.
    endings: HashSet<String>,
    /// The folders that hold one of its files, each with its parents.
    folders: HashSet<String>,
}

impl Followed {
    fn of<'a>(paths: impl Iterator<Item = &'a str>) -> Followed {
        let mut followed = Followed::default();
        for path in paths {
            let lower = path.to_lowercase();
            if let Some((_, ending)) = lower.rsplit_once('/').map_or(&*lower, |(_, name)| name).rsplit_once('.') {
                followed.endings.insert(ending.to_string());
            }
            for (at, _) in lower.match_indices('/') {
                followed.folders.insert(lower[..at].to_string());
            }
        }
        followed
    }
}

/// Whether the link `to`, lying at `path` in the folder, points out of it.
fn points_out(path: &str, to: &str) -> bool {
    if to.starts_with('/') || to.starts_with('~') {
        return true;
    }
    let mut depth = path.matches('/').count();
    for part in to.split('/') {
        match part {
            ".." if depth == 0 => return true,
            ".." => depth -= 1,
            "" | "." => {}
            _ => depth += 1,
        }
    }
    false
}

/// The last name of a folder or a file.
fn leaf(path: &str) -> &str {
    path.rsplit_once('/').map_or(path, |(_, name)| name)
}

/// Whether `path` is in a folder of tools that is nobody's work: dependencies and caches.
fn cached(path: &str) -> bool {
    path.match_indices('/').any(|(at, _)| {
        let folder = leaf(&path[..at]);
        NEVER.contains(&folder) || CACHES.contains(&folder)
    })
}

/// Whether one of the folders of `path` is a build result that git follows nothing of.
fn built(path: &str, followed: &Followed) -> bool {
    path.match_indices('/').any(|(at, _)| {
        let prefix = &path[..at];
        BUILT.contains(&leaf(prefix)) && !followed.folders.contains(prefix)
    })
}

/// Why this one file is held, leaving aside its neighbours.
fn own_reason(file: &NewFile, followed: &Followed) -> Option<Held> {
    let lower = file.path.to_lowercase();
    let name = leaf(&lower);
    if lower.ends_with('/') {
        return Some(Held::Repository);
    }
    // a name that is not text cannot be given to git as it is
    if lower.contains(char::REPLACEMENT_CHARACTER) {
        return Some(Held::Unknown);
    }
    // whatever such a folder holds, keys for its own tests included, goes with the folder
    if cached(&lower) {
        return Some(Held::Built);
    }
    if secret_name(name) || says_secret(&lower, &file.content) {
        return Some(Held::Secret);
    }
    if built(&lower, followed) {
        return Some(Held::Built);
    }
    if let Some(to) = &file.link {
        return points_out(&file.path, to).then_some(Held::Link);
    }
    if file.size > MOST_TEXT {
        return Some(Held::Large);
    }
    let ext = name.rsplit_once('.').map_or("", |(_, ext)| ext);
    if PICTURE.contains(&ext) || WEB_FONT.contains(&ext) {
        return (file.size > MOST_PICTURE).then_some(Held::Large);
    }
    // as git does it: a zero byte near the start says binary
    if file.content.iter().take(8000).any(|byte| *byte == 0) {
        return Some(Held::Binary);
    }
    let script = file.content.starts_with(b"#!");
    let named = NAMES.contains(&name) || name.starts_with("dockerfile.");
    let known = script || named || SOURCE.contains(&ext) || followed.endings.contains(ext);
    (!known).then_some(Held::Unknown)
}

/// Whether a held file is moved aside without a question: nobody means a browser's profile or a cache as work.
fn junk(path: &str, why: Held) -> bool {
    why == Held::Profile || (why == Held::Built && cached(&path.to_lowercase()))
}

/// What of `held` a run or a person has to look at: not what is moved aside by itself, and no output of a run.
pub(crate) fn to_decide(held: Vec<(String, Held)>) -> Vec<(String, Held)> {
    held.into_iter().filter(|(path, why)| !junk(path, *why) && !super::is_output(path)).collect()
}

/// What a person's own commit leaves out: the rest is theirs to decide, and pressing the button did.
pub(crate) fn never_by_hand(why: Held) -> bool {
    matches!(why, Held::Secret | Held::Profile | Held::Built | Held::Repository)
}

/// The folders among `paths` that are a browser's profile: each holds two of the files only a browser makes.
fn profiles<'a>(paths: impl Iterator<Item = &'a str>) -> HashSet<String> {
    let mut marks: HashSet<(String, String)> = HashSet::new();
    for path in paths {
        let Some((folder, name)) = path.rsplit_once('/') else { continue };
        let name = name.to_lowercase();
        if PROFILE_MARKS.contains(&name.as_str()) {
            // Chrome keeps them one folder down, in `Default` or `Profile 1`
            let top = match folder.rsplit_once('/') {
                Some((top, last)) if last == "Default" || last.starts_with("Profile ") => top,
                Some((top, "Network")) => top.rsplit_once('/').map_or(top, |(up, _)| up),
                _ => folder,
            };
            marks.insert((top.to_string(), name));
        }
    }
    let mut seen = HashSet::new();
    marks.into_iter().filter_map(|(folder, _)| (!seen.insert(folder.clone())).then_some(folder)).collect()
}

fn in_one_of(path: &str, folders: &HashSet<String>) -> bool {
    path.match_indices('/').any(|(at, _)| folders.contains(&path[..at]))
}

/// Whether `path` is a file of a browser's profile: all a profile's folder holds, but the code and words a person
/// wrote beside them.
fn of_profile(path: &str, profiles: &HashSet<String>) -> bool {
    let written = path.rsplit_once('.').is_some_and(|(_, ext)| WRITTEN.contains(&ext));
    let beside = path.rsplit_once('/').is_some_and(|(folder, _)| profiles.contains(folder));
    in_one_of(path, profiles) && !(beside && written)
}

/// The files of `files` the board does not commit, each with why.
fn held(files: &[NewFile], followed: &Followed) -> Vec<(String, Held)> {
    let profiles = profiles(files.iter().map(|file| file.path.as_str()));
    let is_picture = |path: &str| {
        let ext = path.rsplit_once('.').map(|(_, ext)| ext.to_lowercase()).unwrap_or_default();
        PICTURE.contains(&ext.as_str()) || WEB_FONT.contains(&ext.as_str())
    };
    let pictures = files.iter().filter(|file| is_picture(&file.path)).count() > MOST_PICTURES;
    let many = files.len() > MOST_FILES;
    files
        .iter()
        .filter_map(|file| {
            let why = if of_profile(&file.path, &profiles) { Some(Held::Profile) } else { own_reason(file, followed) };
            let bulk = (many || pictures && is_picture(&file.path)).then_some(Held::Many);
            why.or(bulk).map(|why| (file.path.clone(), why))
        })
        .collect()
}

/// The files of the folder that are in no commit yet, staged or not. What an open merge brings is in one.
pub(crate) async fn new_in(dir: &str) -> Result<Vec<String>, Error> {
    let changed = changes::status(Path::new(dir)).await.map_err(Error::Other)?;
    let mut new: Vec<String> = changed.iter().filter(|change| change.is_new()).map(changes::Change::name).collect();
    for merging in ["MERGE_HEAD", "CHERRY_PICK_HEAD"] {
        if new.is_empty() {
            break;
        }
        let there = paths_of(dir, merging).await?;
        new.retain(|path| !there.contains(path));
    }
    // added and deleted again: there is nothing to commit and nothing to decide
    new.retain(|path| {
        path.contains(char::REPLACEMENT_CHARACTER) || Path::new(dir).join(path).symlink_metadata().is_ok()
    });
    Ok(new)
}

/// What the commit `rev` holds: each path with the id of its content. Nothing when there is no such commit.
async fn blobs_of(repo: &str, rev: &str) -> Result<HashMap<String, String>, Error> {
    let out = git_try(repo, &["ls-tree", "-r", "-z", rev]).await?;
    let entry = |line: &str| {
        let (about, path) = line.split_once('\t')?;
        Some((path.to_string(), about.rsplit(' ').next()?.to_string()))
    };
    Ok(out.stdout.split('\0').filter_map(entry).collect())
}

/// What the commit `rev` holds, as paths.
async fn paths_of(repo: &str, rev: &str) -> Result<HashSet<String>, Error> {
    Ok(blobs_of(repo, rev).await?.into_keys().collect())
}

/// One new file as [`held`] looks at it; the content only when the path alone does not decide.
fn read(root: &Path, path: String, decided: bool) -> NewFile {
    let at = root.join(&path);
    let mut file = NewFile { path, ..NewFile::default() };
    let Ok(meta) = at.symlink_metadata() else { return file };
    if meta.is_symlink() {
        file.link = std::fs::read_link(&at).ok().map(|to| to.to_string_lossy().into_owned());
    } else if meta.is_file() {
        file.size = meta.len();
        if !decided && file.size <= MOST_TEXT {
            file.content = std::fs::read(&at).unwrap_or_default();
        }
    }
    file
}

/// Of `new`, the files that are one of `followed` under another name: the same content, and the old one gone.
async fn renamed(dir: &str, followed: &HashMap<String, String>, new: &[&String]) -> Result<HashSet<String>, Error> {
    let root = Path::new(dir);
    let gone = followed.iter().filter(|(path, _)| root.join(path).symlink_metadata().is_err());
    let old: HashSet<&str> = gone.map(|(_, id)| id.as_str()).collect();
    let mut same = HashSet::new();
    if old.is_empty() {
        return Ok(same);
    }
    // only a plain file: git refuses the whole call for a folder, and follows a link out of this one
    let is_file = |path: &str| root.join(path).symlink_metadata().is_ok_and(|meta| meta.is_file());
    let files: Vec<&String> = new.iter().copied().filter(|path| is_file(path)).collect();
    for some in files.chunks(AT_ONCE) {
        let mut args = vec!["hash-object", "--"];
        args.extend(some.iter().map(|path| path.as_str()));
        let ids = git_try(dir, &args).await?;
        if ids.returncode == 0 {
            let moved = some.iter().zip(ids.stdout.lines()).filter(|(_, id)| old.contains(id));
            same.extend(moved.map(|(path, _)| (*path).clone()));
        }
    }
    Ok(same)
}

/// The new files of the folder that the board does not commit, each with why.
pub(crate) async fn held_in(dir: &str) -> Result<Vec<(String, Held)>, Error> {
    let new = new_in(dir).await?;
    if new.is_empty() {
        return Ok(Vec::new());
    }
    let followed = blobs_of(dir, "HEAD").await?;
    let profiles = profiles(new.iter().map(String::as_str));
    // what goes with a profile or with the dependencies is not read at all
    let decided = |path: &str| of_profile(path, &profiles) || cached(&path.to_lowercase());
    let read_these: Vec<&String> = new.iter().filter(|path| !decided(path)).collect();
    let moved = renamed(dir, &followed, &read_these).await?;
    let root = PathBuf::from(dir);
    tokio::task::spawn_blocking(move || {
        let files: Vec<NewFile> = new
            .into_iter()
            .filter(|path| !moved.contains(path))
            .map(|path| {
                let decided = of_profile(&path, &profiles) || cached(&path.to_lowercase());
                read(&root, path, decided)
            })
            .collect();
        held(&files, &Followed::of(followed.keys().map(String::as_str)))
    })
    .await
    .map_err(|e| Error::Other(e.to_string()))
}

/// Takes `paths` out of the index, those of them that are only there.
pub(crate) async fn unstage(dir: &str, paths: &[String]) -> Result<(), Error> {
    if paths.is_empty() {
        return Ok(());
    }
    let added = git(dir, &["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=A"]).await?;
    let added: HashSet<&str> = added.stdout.split('\0').collect();
    let staged: Vec<String> = paths.iter().filter(|path| added.contains(path.as_str())).cloned().collect();
    with_paths(dir, &["reset", "-q"], &staged).await
}

/// Runs `git <args> -- <paths>` for every path as it is written, a few at a time.
pub(crate) async fn with_paths(dir: &str, args: &[&str], paths: &[String]) -> Result<(), Error> {
    for some in paths.chunks(AT_ONCE) {
        let literal: Vec<String> = some.iter().map(|path| format!(":(literal){path}")).collect();
        let mut command = args.to_vec();
        command.push("--");
        command.extend(literal.iter().map(String::as_str));
        git(dir, &command).await?;
    }
    Ok(())
}

/// Moves what nobody means as work, browser profiles and caches, out of the ticket's folder into the folder
/// `<worktree>-outputs` beside it, which the board never cleans. Nothing is deleted; the work log says where it is.
pub(crate) async fn clear(row: &ai_worktree::Model) -> Result<(), Error> {
    let held = held_in(&row.path).await?;
    let aside: Vec<String> = held.into_iter().filter(|(path, why)| junk(path, *why)).map(|(path, _)| path).collect();
    if aside.is_empty() {
        return Ok(());
    }
    // what is staged of it leaves the index first
    unstage(&row.path, &aside).await?;
    let name = kb_base::time::local_now().format("%Y-%m-%d-%H%M%S").to_string();
    let dest = super::outputs::free_folder(Path::new(&format!("{}-outputs", row.path)), &name);
    let (root, to) = (PathBuf::from(&row.path), dest.clone());
    let moved = tokio::task::spawn_blocking(move || move_out(&root, &to, aside))
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    if moved.is_empty() {
        return Ok(());
    }
    let mut names: Vec<String> = moved.iter().take(MOST_NAMED).map(|path| format!("- `{path}`")).collect();
    if moved.len() > MOST_NAMED {
        names.push(format!("- … and {} more", moved.len() - MOST_NAMED));
    }
    let note = format!(
        "{BOARD_NOTE}: {} file(s) of a browser profile, dependencies or a cache moved from the ticket's folder to `{}`:\n{}",
        moved.len(),
        dest.display(),
        names.join("\n"),
    );
    tell(&row.ticket_id, &note).await
}

/// Renames each of `paths` from `root` to `dest`, a link as the link it is, and takes the folders left empty away.
fn move_out(root: &Path, dest: &Path, paths: Vec<String>) -> Vec<String> {
    let mut moved = Vec::new();
    for path in paths {
        let (from, to) = (root.join(&path), dest.join(&path));
        let made = to.parent().is_some_and(|parent| std::fs::create_dir_all(parent).is_ok());
        if !made || std::fs::rename(&from, &to).is_err() {
            continue;
        }
        moved.push(path);
        // only empty folders go
        for folder in from.ancestors().skip(1).take_while(|folder| *folder != root) {
            if std::fs::remove_dir(folder).is_err() {
                break;
            }
        }
    }
    moved
}

/// Writes `note` into the ticket's work log as the board's.
pub(crate) async fn tell(ticket_id: &str, note: &str) -> Result<(), Error> {
    let session = kb_db::session();
    let note = kb_board::tickets::NewWorkLog::new("Kanban Board", "Other", note);
    kb_board::tickets::add_work_log(&session, ticket_id, note).await.map_err(|e| Error::Other(e.to_string()))?;
    Ok(())
}

/// Whether the file is in a folder of tests, where a key is a made-up one.
fn of_a_test(path: &str) -> bool {
    path.to_lowercase()
        .split('/')
        .any(|part| ["test", "tests", "testdata", "fixtures", "__tests__", "spec", "mocks"].contains(&part))
}

/// Whether a file a commit added lines to says a secret in one of them. `log` is its `git log -p`.
fn says_in_patch(path: &str, log: &str) -> bool {
    let lower = path.to_lowercase();
    log.lines()
        .filter(|line| !line.starts_with("+++ "))
        .filter_map(|line| line.strip_prefix('+'))
        .any(|added| says_secret(&lower, added.as_bytes()))
}

/// The commits of `head` that none of `not` has, as git is asked about them.
struct Range<'a> {
    repo: &'a str,
    head: &'a str,
    not: Vec<&'a str>,
}

impl<'a> Range<'a> {
    async fn of(repo: &'a str, head: &'a str, not: &[&'a str]) -> Result<Range<'a>, Error> {
        let mut known = Vec::new();
        for rev in not {
            let commit = format!("{rev}^{{commit}}");
            if git_try(repo, &["rev-parse", "--verify", "-q", &commit]).await?.returncode == 0 {
                known.push(*rev);
            }
        }
        Ok(Range { repo, head, not: known })
    }

    /// `git log <how>` over these commits, of `paths` or of everything; a merge shows what it changed for the branch.
    async fn log(&self, how: &[&str], paths: &[String]) -> Result<String, Error> {
        let mut args = vec!["-c", "core.quotepath=false", "log", "--diff-merges=first-parent", "--no-renames"];
        args.extend(["--no-color", "--no-textconv", "--no-ext-diff", "--format="]);
        args.extend(how);
        args.push(self.head);
        if !self.not.is_empty() {
            args.push("--not");
            args.extend(&self.not);
        }
        args.push("--");
        args.extend(paths.iter().map(String::as_str));
        Ok(git(self.repo, &args).await?.stdout)
    }

    /// The blobs the commits give each of `paths`, sorted, each once.
    async fn blobs(&self, paths: &[&str]) -> Result<HashMap<String, Vec<String>>, Error> {
        let mut found: HashMap<String, Vec<String>> = HashMap::new();
        for some in paths.chunks(AT_ONCE) {
            let some: Vec<String> = some.iter().map(|path| format!(":(literal){path}")).collect();
            let log = self.log(&["--raw", "--no-abbrev", "-z"], &some).await?;
            // `:<mode> <mode> <blob> <blob> <letter>`, then the path; a deletion gives no blob
            let mut parts = log.split('\0');
            while let Some(part) = parts.next() {
                let Some(about) = part.trim_start_matches('\n').strip_prefix(':') else { continue };
                let (Some(blob), Some(path)) = (about.split(' ').nth(3), parts.next()) else { continue };
                if blob.bytes().any(|digit| digit != b'0') {
                    found.entry(path.to_string()).or_default().push(blob.to_string());
                }
            }
        }
        for blobs in found.values_mut() {
            blobs.sort_unstable();
            blobs.dedup();
        }
        Ok(found)
    }

    /// Of `files`, those a commit added a secret to.
    async fn secrets(&self, files: &[&str]) -> Result<HashSet<String>, Error> {
        let picked = format!("-G{MAY_SAY}");
        let mut found = HashSet::new();
        for some in files.chunks(AT_ONCE) {
            let paths: Vec<String> = some.iter().map(|path| format!(":(literal){path}")).collect();
            let may = self.log(&[&picked, "-z", "--name-only"], &paths).await?;
            let mut look = names_of(&may);
            look.extend(some.iter().filter(|path| settings_of_secrets(&path.to_lowercase())));
            look.sort_unstable();
            look.dedup();
            for path in look {
                let one = [format!(":(literal){path}")];
                if says_in_patch(path, &self.log(&["-p"], &one).await?) {
                    found.insert(path.to_string());
                }
            }
        }
        Ok(found)
    }
}

/// The paths of a `git log -z --name-only`, each once.
fn names_of(log: &str) -> Vec<&str> {
    let mut names: Vec<&str> = log.split('\0').map(|path| path.trim_start_matches('\n')).collect();
    names.retain(|path| !path.is_empty());
    names.sort_unstable();
    names.dedup();
    names
}

/// The files the commits of `head` bring that must not be pushed, each with why: those of a browser profile, keys and
/// logins, and dependencies. Only the commits that none of `not` has count, and only files none of `not` holds; a
/// later commit that deletes a file does not take it out. A made-up key in a folder of tests does not count.
pub(crate) async fn in_history(repo: &str, head: &str, not: &[&str]) -> Result<Vec<(String, Held)>, Error> {
    let range = Range::of(repo, head, not).await?;
    let names = range.log(&["-z", "--name-only", "--diff-filter=d"], &[]).await?;
    let mut new = names_of(&names);
    for rev in &range.not {
        let there = paths_of(repo, rev).await?;
        new.retain(|path| !there.contains(*path));
    }
    let real: Vec<&str> = new.iter().copied().filter(|path| !of_a_test(path)).collect();
    let said = range.secrets(&real).await?;
    let profiles = profiles(new.iter().copied());
    let why = |path: &str| {
        let lower = path.to_lowercase();
        if of_profile(path, &profiles) {
            Some(Held::Profile)
        } else if !of_a_test(path) && (sure_secret_name(leaf(&lower)) || said.contains(path)) {
            Some(Held::Secret)
        } else {
            let folders = lower.rsplit_once('/').map_or("", |(folders, _)| folders);
            folders.split('/').any(|folder| NEVER.contains(&folder)).then_some(Held::Built)
        }
    };
    Ok(new.into_iter().filter_map(|path| why(path).map(|why| (path.to_string(), why))).collect())
}

/// The word a person gives who has looked at `held`, the files the commits of `head` that none of `not` has bring.
pub(crate) async fn looked_at(
    repo: &str,
    head: &str,
    not: &[&str],
    held: &[(String, Held)],
) -> Result<Vec<Fine>, Error> {
    let range = Range::of(repo, head, not).await?;
    let paths: Vec<&str> = held.iter().map(|(path, _)| path.as_str()).collect();
    let mut blobs = range.blobs(&paths).await?;
    Ok(paths.iter().map(|path| Fine { path: (*path).into(), blobs: blobs.remove(*path).unwrap_or_default() }).collect())
}

/// `found` of [`in_history`] without the files a person said are fine, for as long as the commits give them nothing
/// they have not looked at.
pub(crate) async fn not_said_fine(
    repo: &str,
    head: &str,
    not: &[&str],
    found: Vec<(String, Held)>,
    fine: &[Fine],
) -> Result<Vec<(String, Held)>, Error> {
    if fine.is_empty() {
        return Ok(found);
    }
    let now = looked_at(repo, head, not, &found).await?;
    let covered = |one: &Fine| {
        let said: HashSet<&String> = fine.iter().filter(|f| f.path == one.path).flat_map(|f| &f.blobs).collect();
        !one.blobs.is_empty() && one.blobs.iter().all(|blob| said.contains(blob))
    };
    Ok(found.into_iter().zip(now).filter(|(_, now)| !covered(now)).map(|(held, _)| held).collect())
}

/// The files of `held` as a part of a sentence, the worst first.
fn listed(held: &[(String, Held)]) -> String {
    let mut sorted: Vec<&(String, Held)> = held.iter().collect();
    sorted.sort_by_key(|(_, why)| *why as u8);
    let shown: Vec<String> =
        sorted.iter().take(MOST_NAMED).map(|(path, why)| format!("`{path}` ({})", why.words())).collect();
    let more = held.len().saturating_sub(MOST_NAMED);
    let more = if more > 0 { format!(" and {more} more") } else { String::new() };
    format!("{}{more}", shown.join(", "))
}

/// What a run or a person is told about new files the board did not commit.
pub(crate) fn not_committed(held: &[(String, Held)]) -> String {
    format!(
        "These new files are not committed: {}. Commit what belongs to the ticket; delete the rest or move it out of \
         the folder.",
        listed(held)
    )
}

/// What a run or a person is told about commits that hold files which must not be pushed.
pub(crate) fn in_commits(held: &[(String, Held)]) -> String {
    format!(
        "Commits of this branch hold files that must not be pushed: {}. Deleting them in a later commit is not enough. \
         `git log --diff-filter=A -- <file>` finds the commit that brought one: `git reset --soft` to the commit before \
         it, `git restore --staged <file>`, move the file out of the folder, and commit again. Never force-push: when \
         that commit was pushed already, say so, a person has to take it out and replace the secret.",
        listed(held)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(path: &str, content: &str) -> NewFile {
        NewFile { path: path.into(), size: content.len() as u64, content: content.into(), link: None }
    }

    fn one(file: NewFile) -> Option<Held> {
        held(&[file], &Followed::default()).pop().map(|(_, why)| why)
    }

    fn why(path: &str) -> Option<Held> {
        one(text(path, "words"))
    }

    #[test]
    fn source_and_docs_are_committed() {
        for path in [
            "src/main.rs",
            "docs/a note.md",
            "Dockerfile",
            "web/.env.example",
            "package-lock.json",
            "scripts/run.sh",
            "src/credentials.ts",
            "src/token.rs",
            "assets/logo.png",
            "tài liệu/đọc.md",
            "src/build.rs",
            ".github/workflows/ci.yml",
        ] {
            assert_eq!(why(path), None, "{path}");
        }
    }

    #[test]
    fn what_is_not_plainly_work_is_held_by_its_name() {
        for (path, expected) in [
            (".env", Held::Secret),
            ("app/.env.local", Held::Secret),
            ("prod.env", Held::Secret),
            ("certs/server.pem", Held::Secret),
            ("id_rsa", Held::Secret),
            ("credentials.json", Held::Secret),
            ("Login Data", Held::Secret),
            ("qa-run/Login Data", Held::Secret),
            ("cookies.txt", Held::Secret),
            ("node_modules/x/index.js", Held::Built),
            ("app/dist/main.js", Held::Built),
            ("x/__pycache__/a.pyc", Held::Built),
            ("data.db", Held::Unknown),
            ("setup.dmg", Held::Unknown),
            ("noextension", Held::Unknown),
        ] {
            assert_eq!(why(path), Some(expected), "{path}");
        }
    }

    #[test]
    fn a_browser_profile_is_held_with_all_that_is_in_its_folder() {
        let files = [
            text("p/Local State", "{}"),
            text("p/Default/Preferences.json", "{}"),
            text("p/Default/Cookies", "x"),
            text("src/a.rs", "fn a() {}"),
        ];
        let held: Vec<String> = held(&files, &Followed::default()).into_iter().map(|(path, _)| path).collect();
        assert_eq!(held, ["p/Local State", "p/Default/Preferences.json", "p/Default/Cookies"]);
    }

    #[test]
    fn what_a_file_says_and_how_big_it_is_count_too() {
        let key = ["-----BEGIN RSA PRIVATE", " KEY-----\nabc"].concat();
        assert_eq!(one(text("notes.md", &key)), Some(Held::Secret));
        let token = format!("token = {}{}", "ghp_", "a".repeat(36));
        assert_eq!(one(text("src/a.py", &token)), Some(Held::Secret));
        assert_eq!(one(text("src/a.py", "sk-learn and ghp_short")), None);
        assert_eq!(one(text("tokens.json", r##"{"color": "#fff"}"##)), None);
        assert_eq!(one(text(".npmrc", "save-exact=true")), None);
        assert_eq!(one(text(".npmrc", "//r/:_authToken=abcdefgh12")), Some(Held::Secret));
        assert_eq!(one(text("src/a.py", "a\0b")), Some(Held::Binary));
        let large = NewFile { path: "a.json".into(), size: MOST_TEXT + 1, ..NewFile::default() };
        assert_eq!(one(large), Some(Held::Large));
        let picture = NewFile { path: "a.png".into(), size: MOST_PICTURE + 1, ..NewFile::default() };
        assert_eq!(one(picture), Some(Held::Large));
        let link = |path: &str, to: &str| NewFile { path: path.into(), link: Some(to.into()), ..NewFile::default() };
        assert_eq!(one(link("l", "/etc/passwd")), Some(Held::Link));
        assert_eq!(one(link("a/l", "../../x")), Some(Held::Link));
        assert_eq!(one(link("a/l", "../src/a.rs")), None);
        assert_eq!(why("sub/"), Some(Held::Repository));
    }

    #[test]
    fn what_git_follows_already_says_what_is_work_here() {
        let followed = Followed::of(["build/make.sh", "data/one.fixture"].into_iter());
        for path in ["build/other.sh", "data/two.fixture"] {
            assert_eq!(held(&[text(path, "words")], &followed), [], "{path}");
        }
    }

    #[test]
    fn code_that_only_speaks_of_a_password_is_work() {
        for line in ["self._password = password", "hashed_password = hash_password(raw)", "k = 'AKIAIOSFODNN7EXAMPLE'"]
        {
            assert_eq!(one(text("src/a.py", line)), None, "{line}");
        }
        assert_eq!(one(text(".npmrc", "//r/:_authToken=${NPM_TOKEN}")), None);
        let saved = r#"{"cookies": [{"name": "sid", "value": "x", "httpOnly": true}]}"#;
        assert_eq!(one(text("e2e/state.json", saved)), Some(Held::Secret));
        assert_eq!(one(text("tool", "#!/bin/sh\necho")), None);
    }

    #[test]
    fn a_settings_file_with_a_password_in_it_is_a_secret_and_one_without_is_judged_by_its_name_alone() {
        for (path, line) in [
            (".env.production", "DB_PASSWORD=hunter2"),
            ("config/credentials.json", r#"{"password": "hunter2"}"#),
            ("app/.env.staging", "DATABASE_URL=postgres://app:hunter2@db/app"),
            (".env.production", "DB_PASS=hunter2"),
            // put together, so that a scanner of secrets does not take the sample for a real one
            (".env.production", concat!("SMTP_", "PASS=hunter22")),
            (".env.production", "MYSQL_PWD=hunter2"),
            (".env.production", "REDIS_URL=redis://:hunter2@redis:6379/0"),
            (".env.production", "DATABASE_URL=postgres://app:p$ss@db/x"),
            (".env.production", "APP_KEY=base64:dGhlIGtleSBvZiB0aGUgYXBwbGljYXRpb24="),
            (".env.production", "DB_PASSWORD=12345678"),
            (".env.production", "SECRET_KEY=s3cr3t-value"),
            (".env.production", "PASSWORD_PRODUCTION=hunter2"),
        ] {
            assert!(says_secret(path, line.as_bytes()), "{path}");
        }
        for (path, line) in [
            (".env.production", "VITE_API_URL=https://api.example.com"),
            ("chart/templates/secrets.yaml", "  password: {{ .Values.password }}"),
            ("secrets.yaml", "password: ENC[AES256_GCM,data:abc]"),
            ("locales/en/credentials.json", r#"  "password": "Password""#),
            ("src/login.py", "password = \"hunter2\""),
            (".env.production", "MAX_TOKENS=4096"),
            (".env.production", "ACCESS_TOKEN_EXPIRE_MINUTES=1440"),
            (".env.production", "TOKEN_REQUIRED=true"),
            (".env.production", "PASSWORD_RESET_URL=https://a.example/reset"),
            (".env.production", "TOKEN_ENDPOINT=https://auth.example/token"),
            (".env.production", "API_KEY=your-api-key"),
            (".env.production", "DB_PASSWORD=changeme"),
            (".env.production", "COMPASS_URL=nothing-secret"),
            (".env.production", "REDIS_URL=redis://cache:6379/0"),
            (".env.production", "PROXY=http://proxy.example:8080/a@b"),
            ("k8s/secrets.yaml", "  secretName: app-tls"),
        ] {
            assert!(!says_secret(path, line.as_bytes()), "{path}");
        }
    }

    #[test]
    fn a_test_beside_the_files_of_a_profile_is_work() {
        let files = [text("e2e/Local State", "{}"), text("e2e/Default/Cookies", "x"), text("e2e/login.spec.ts", "it")];
        let held: Vec<String> = held(&files, &Followed::default()).into_iter().map(|(path, _)| path).collect();
        assert_eq!(held, ["e2e/Local State", "e2e/Default/Cookies"]);
    }

    #[tokio::test]
    async fn the_word_of_a_person_is_for_the_files_as_they_were_looked_at() {
        let dir = tempfile::tempdir().expect("temporary folder");
        let repo = dir.path().to_str().expect("a path");
        let write = |name: &str, content: &str| std::fs::write(dir.path().join(name), content).expect("a file");
        let commit = async || {
            git(repo, &["add", "-A", "-f"]).await.expect("add");
            git(repo, &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-qm", "x"]).await.expect("commit");
        };
        git(repo, &["init", "-q", "-b", "main"]).await.expect("init");
        write("a.txt", "one");
        commit().await;
        git(repo, &["checkout", "-q", "-b", "work"]).await.expect("branch");
        write(".env", "LOCAL=1");
        commit().await;
        let held = async || in_history(repo, "work", &["main"]).await.expect("read");
        let fine = looked_at(repo, "work", &["main"], &held().await).await.expect("read");
        let left = async || {
            let found = held().await;
            let left = not_said_fine(repo, "work", &["main"], found, &fine).await.expect("read");
            left.into_iter().map(|(path, _)| path).collect::<Vec<_>>()
        };
        assert_eq!(left().await, Vec::<String>::new());
        // a new one asks again, and only for itself
        std::fs::create_dir_all(dir.path().join("web")).expect("folder");
        write("web/.env", "x");
        commit().await;
        assert_eq!(left().await, ["web/.env"]);
        // and so does one that says something else now
        write(".env", "LOCAL=2");
        commit().await;
        assert_eq!(left().await, [".env", "web/.env"]);
    }

    #[tokio::test]
    async fn a_followed_file_under_another_name_is_not_new_to_the_board() {
        let folder = repository();
        let repo = folder.path();
        commit(repo, "model.bin", "a\0b");
        std::fs::rename(repo.join("model.bin"), repo.join("model2.bin")).expect("renamed");
        put(repo, "other.bin", "c\0d");
        let held = held_in(repo.to_str().expect("a path")).await.expect("read");
        assert_eq!(held, [("other.bin".to_string(), Held::Binary)]);
    }

    #[tokio::test]
    async fn what_is_among_the_dependencies_is_never_read_as_a_renamed_file() {
        let folder = repository();
        let repo = folder.path();
        commit(repo, "model.bin", "a\0b");
        std::fs::remove_file(repo.join("model.bin")).expect("deleted");
        put(repo, "node_modules/x/model.bin", "a\0b");
        let held = held_in(repo.to_str().expect("a path")).await.expect("read");
        assert_eq!(held, [("node_modules/x/model.bin".to_string(), Held::Built)]);
    }

    #[test]
    fn a_link_among_the_dependencies_goes_with_them() {
        let link = |path: &str, to: &str| NewFile { path: path.into(), link: Some(to.into()), ..NewFile::default() };
        assert_eq!(one(link("node_modules/.bin/tsc", "../ts/bin/tsc")), Some(Held::Built));
        assert_eq!(one(link(".env", "a.txt")), Some(Held::Secret));
    }

    #[test]
    fn only_a_profile_and_a_cache_are_moved_aside_without_a_question() {
        let paths = ["node_modules/a/key.pem", "src/build/index.ts", "dist/a.js", "shot.png", "data.bin"];
        let files: Vec<NewFile> = paths.iter().map(|path| text(path, "a\0")).collect();
        let held = held(&files, &Followed::default());
        let asked: Vec<String> = to_decide(held).into_iter().map(|(path, _)| path).collect();
        assert_eq!(asked, ["src/build/index.ts", "dist/a.js", "data.bin"]);
        assert!(junk("node_modules/a/key.pem", Held::Built) && !junk("dist/a.js", Held::Built));
    }

    /// Runs git in `repo` as a test person, unsigned.
    fn run(repo: &Path, args: &[&str]) {
        let settings = ["-c", "user.name=a", "-c", "user.email=a@test", "-c", "commit.gpgsign=false"];
        let done = std::process::Command::new("git").args(settings).args(args).current_dir(repo).output();
        assert!(done.is_ok_and(|out| out.status.success()), "git {args:?}");
    }

    fn put(repo: &Path, path: &str, content: &str) {
        let at = repo.join(path);
        std::fs::create_dir_all(at.parent().expect("a parent")).expect("folders");
        std::fs::write(at, content).expect("a file");
    }

    fn commit(repo: &Path, path: &str, content: &str) {
        put(repo, path, content);
        run(repo, &["add", "-f", path]);
        run(repo, &["commit", "-qm", path]);
    }

    fn repository() -> tempfile::TempDir {
        let folder = tempfile::tempdir().expect("a folder");
        run(folder.path(), &["init", "-q", "-b", "main"]);
        // a setting of a person's git that changes how a patch looks
        run(folder.path(), &["config", "diff.noprefix", "true"]);
        commit(folder.path(), "a.txt", "one\n");
        run(folder.path(), &["checkout", "-qb", "work"]);
        folder
    }

    #[tokio::test]
    async fn what_a_branch_brought_is_found_after_it_was_deleted() {
        let folder = repository();
        let repo = folder.path();
        let key = ["gh", "p_", &"b".repeat(36)].concat();
        commit(repo, "src/a \"b\".py", &key);
        commit(repo, "tests/fixtures/.env", &key);
        commit(repo, "src/b.py", "self._password = password\n");
        run(repo, &["rm", "-q", "src/a \"b\".py"]);
        run(repo, &["commit", "-qm", "gone"]);
        let dir = repo.to_str().expect("a path");
        let found = in_history(dir, "work", &["main", "origin/main"]).await.expect("read");
        assert_eq!(found, [("src/a \"b\".py".to_string(), Held::Secret)]);
    }

    #[tokio::test]
    async fn what_an_open_merge_brings_is_not_new() {
        let folder = repository();
        let repo = folder.path();
        commit(repo, "work.txt", "w\n");
        run(repo, &["checkout", "-q", "main"]);
        commit(repo, "seed.sqlite", "s\n");
        run(repo, &["checkout", "-q", "work"]);
        run(repo, &["merge", "-q", "--no-ff", "--no-commit", "main"]);
        put(repo, "new.bin", "n");
        put(repo, "gone.bin", "g");
        run(repo, &["add", "gone.bin"]);
        std::fs::remove_file(repo.join("gone.bin")).expect("gone");
        assert_eq!(new_in(repo.to_str().expect("a path")).await.expect("read"), ["new.bin"]);
    }

    #[test]
    fn very_many_new_files_are_held() {
        let followed = Followed::default();
        let pictures: Vec<NewFile> = (0..=MOST_PICTURES).map(|n| text(&format!("i/{n}.png"), "x")).collect();
        assert_eq!(held(&pictures, &followed).len(), MOST_PICTURES + 1);
        assert_eq!(held(&pictures[1..], &followed), []);
        let many: Vec<NewFile> = (0..=MOST_FILES).map(|n| text(&format!("s/{n}.rs"), "x")).collect();
        assert_eq!(held(&many, &followed).len(), MOST_FILES + 1);
    }
}

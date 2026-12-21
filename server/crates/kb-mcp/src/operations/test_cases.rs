//! Ticket test cases.

use kb_board::proofs;
use kb_board::tickets::{self as svc_tickets, NewTestCase, NewTestCaseRun, TestCaseChanges};
use serde_json::{Value, json};

use crate::common::{ToolError, ToolResult, attach_folder, edit_ticket, notify_on_success};

/// `_localized`: proof and notes with the pictures named by a path copied into the board (`kb_board::proofs`).
async fn localized(proof: Option<&str>, notes: Option<&str>) -> Result<(Option<String>, Option<String>), ToolError> {
    // `"](" not in (proof or "") + (notes or "")`
    let joined = format!("{}{}", proof.unwrap_or_default(), notes.unwrap_or_default());
    if !joined.contains("](") {
        return Ok((proof.map(str::to_string), notes.map(str::to_string)));
    }
    let folder = attach_folder().await?.unwrap_or_default();
    let keep = Default::default();
    let proof = proofs::localize(proof, &folder, false, &keep).await.map_err(|err| ToolError::Value(err.0))?;
    let notes = proofs::localize(notes, &folder, false, &keep).await.map_err(|err| ToolError::Value(err.0))?;
    Ok((proof, notes))
}

/// The files named in one call: for each field of a test case that holds files, the replacement list (`None` leaves
/// the field as it is).
#[derive(Debug, Default)]
pub struct CaseFiles {
    /// Files beside the Notes.
    pub notes: Option<Vec<Value>>,
    /// Files beside the Test data.
    pub test_data: Option<Vec<Value>>,
    /// Files beside the Expected result.
    pub expected: Option<Vec<Value>>,
    /// Add to the files the case has instead of replacing the lists (`update` only).
    pub append: bool,
}

/// Turns what a caller sent for a file list into the file objects the board stores.
///
/// A string is a path: the file is copied into the uploads folder (same rules and refusals as a picture in a
/// proof, see `proofs::ingest_attachment`) and described as `POST /uploads/files` would; its url is added to
/// `copied` so the caller can remove the copy when the call fails later. An object is a file that is already
/// uploaded (`{url: "/uploads/...", ...}`); it is kept, with `id` and `name` filled in when missing.
///
/// # Errors
/// A refused file, an entry that is neither a string nor an object, or an object without an `/uploads/` url.
/// The copies made before the refusal are in `copied`.
pub async fn file_objects(label: &str, given: &[Value], copied: &mut Vec<String>) -> Result<Vec<Value>, ToolError> {
    let mut out: Vec<Value> = Vec::with_capacity(given.len());
    let mut folder: Option<Vec<String>> = None;
    for entry in given {
        match entry {
            Value::String(path) => {
                if folder.is_none() {
                    folder = Some(attach_folder().await?.unwrap_or_default());
                }
                let folder = folder.as_deref().unwrap_or_default();
                let file = proofs::ingest_attachment(path, folder).await.map_err(|err| ToolError::Value(err.0))?;
                copied.extend(file["url"].as_str().map(str::to_string));
                out.push(file);
            }
            Value::Object(file) => out.push(object_file(label, file)?),
            other => {
                return Err(ToolError::Value(format!(
                    "{label}: each file is a path (text) or a file object, not {other}."
                )));
            }
        }
    }
    Ok(out)
}

/// Removes the copies a refused call made in the uploads folder.
async fn discard(copied: &[String]) {
    let dir = kb_files::uploads::get_uploads_dir(false);
    for url in copied {
        let _ = tokio::fs::remove_file(dir.join(url.trim_start_matches("/uploads/"))).await;
    }
}

/// An already uploaded file object, checked against the uploads folder and described from the file itself.
///
/// The `url` must be `/uploads/<name>` of a file that exists there. `size` and `type` are those of the file (what the
/// caller sent for them is not trusted); `id` is kept when it is text, else made as the upload route makes it; `name`
/// is the caller's, cut to its last path part and 200 characters, without control characters.
fn object_file(label: &str, file: &serde_json::Map<String, Value>) -> Result<Value, ToolError> {
    let url = file.get("url").and_then(Value::as_str).unwrap_or_default();
    let stored = url.strip_prefix("/uploads/").unwrap_or_default();
    let refused = || {
        ToolError::Value(format!(
            "{label}: a file object needs a `url` of a file already in the board's uploads (/uploads/<name>), got \
             '{url}'. Give a path to attach a file from this computer."
        ))
    };
    if stored.is_empty() || stored.split(['/', '\\']).any(|part| part.is_empty() || part == "..") {
        return Err(refused());
    }
    let path = kb_files::uploads::get_uploads_dir(false).join(stored);
    let Ok(meta) = std::fs::metadata(&path) else { return Err(refused()) };
    if !meta.is_file() {
        return Err(refused());
    }
    let stem: Vec<char> = kb_files::pathlib::stem(stored).chars().collect();
    let id = match file.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()) {
        Some(id) => id.to_string(),
        None => stem[stem.len().saturating_sub(12)..].iter().collect(),
    };
    let given = file.get("name").and_then(Value::as_str).unwrap_or(stored);
    let name: String = kb_files::pathlib::name(given).chars().filter(|c| !c.is_control()).take(200).collect();
    let name = if name.is_empty() { stored.to_string() } else { name };
    let suffix = kb_files::pathlib::suffix(stored).to_lowercase();
    let mime = kb_files::uploads::mime_by_extension(&suffix).unwrap_or("application/octet-stream");
    Ok(json!({"id": id, "name": name, "url": url, "size": meta.len(), "type": mime}))
}

/// One file list of a call as file objects (`None` when the call leaves it out).
async fn one_list(
    label: &str,
    given: &Option<Vec<Value>>,
    copied: &mut Vec<String>,
) -> Result<Option<Vec<Value>>, ToolError> {
    match given {
        Some(list) => file_objects(label, list, copied).await.map(Some),
        None => Ok(None),
    }
}

/// The three file lists of a call as file objects; the urls of the copies made go to `copied`.
async fn resolved(files: &CaseFiles, copied: &mut Vec<String>) -> Result<CaseFiles, ToolError> {
    Ok(CaseFiles {
        notes: one_list("notes_files", &files.notes, copied).await?,
        test_data: one_list("test_data_files", &files.test_data, copied).await?,
        expected: one_list("expected_files", &files.expected, copied).await?,
        append: files.append,
    })
}

/// Add a test case to a ticket to track verification. It gets a code 'TC-<n>' (shown in the returned `test_cases`).
/// With the ticket's "Done requires: all test cases passed" guard on, the ticket cannot move to 'done' until every
/// test case has status 'pass'. Returns the updated ticket.
#[allow(clippy::too_many_arguments)]
pub async fn add_test_case(
    ticket_id: &str,
    title: &str,
    status: &str,
    description: Option<&str>,
    expected_result: Option<&str>,
    notes: Option<&str>,
    proof: Option<&str>,
    note: Option<&str>,
    assignee: Option<&str>,
    files: CaseFiles,
) -> ToolResult {
    notify_on_success(async {
        let (proof, notes) = localized(proof, notes).await?;
        let mut copied = Vec::new();
        let done = async {
            let files = resolved(&files, &mut copied).await?;
            edit_ticket(ticket_id, None, |s, _| async move {
                let new = NewTestCase {
                    status,
                    proof: proof.as_deref(),
                    note,
                    description,
                    expected_result,
                    notes: notes.as_deref(),
                    assignee,
                    notes_files: files.notes.as_deref(),
                    test_data_files: files.test_data.as_deref(),
                    expected_files: files.expected.as_deref(),
                    ..NewTestCase::new(title)
                };
                svc_tickets::add_test_case(&s, ticket_id, new).await.map_err(ToolError::from)
            })
            .await
        }
        .await;
        if done.is_err() {
            discard(&copied).await;
        }
        done
    })
    .await
}

/// Update a test case, typically its `status` after running it (and `proof`). Omitted fields are unchanged.
/// Returns the updated ticket.
#[allow(clippy::too_many_arguments)]
pub async fn update_test_case(
    ticket_id: &str,
    test_case_id: &str,
    title: Option<&str>,
    status: Option<&str>,
    description: Option<&str>,
    expected_result: Option<&str>,
    notes: Option<&str>,
    proof: Option<&str>,
    note: Option<&str>,
    assignee: Option<&str>,
    files: CaseFiles,
) -> ToolResult {
    notify_on_success(async {
        let (proof, notes) = localized(proof, notes).await?;
        let mut copied = Vec::new();
        let done = async {
            let files = resolved(&files, &mut copied).await?;
            edit_ticket(ticket_id, Some(("test_case", test_case_id)), |s, tid| async move {
                let changes = TestCaseChanges {
                    status,
                    proof: proof.as_deref(),
                    note,
                    title,
                    description,
                    expected_result,
                    notes: notes.as_deref(),
                    assignee,
                    notes_files: files.notes.as_deref(),
                    test_data_files: files.test_data.as_deref(),
                    expected_files: files.expected.as_deref(),
                    append_files: files.append,
                    ..TestCaseChanges::default()
                };
                svc_tickets::update_test_case(&s, ticket_id, &tid.unwrap_or_default(), changes)
                    .await
                    .map_err(ToolError::from)
            })
            .await
        }
        .await;
        if done.is_err() {
            discard(&copied).await;
        }
        done
    })
    .await
}

/// Record an independent run result (`executor` or `tester`) on a test case. Returns the updated ticket.
///
/// `files` (paths or file objects, see `file_objects`) are added to the case's `notes_files`, and a link to each is
/// written at the end of the run's proof so the run shows them.
pub async fn record_test_case_run(
    ticket_id: &str,
    test_case_id: &str,
    role: &str,
    status: &str,
    proof: Option<&str>,
    by: Option<&str>,
    files: Option<Vec<Value>>,
) -> ToolResult {
    notify_on_success(async {
        let (mut proof, _) = localized(proof, None).await?;
        let mut copied = Vec::new();
        let done = async {
            let files = match files {
                Some(list) => file_objects("files", &list, &mut copied).await?,
                None => Vec::new(),
            };
            if !files.is_empty() {
                let links: Vec<String> = files
                    .iter()
                    .map(|f| {
                        let name: String = f["name"]
                            .as_str()
                            .unwrap_or("file")
                            .chars()
                            .filter(|c| !c.is_control() && *c != '[' && *c != ']')
                            .collect();
                        let url = f["url"].as_str().unwrap_or_default();
                        let image = f["type"].as_str().is_some_and(|t| t.starts_with("image/"));
                        format!("{}[{name}]({url})", if image { "!" } else { "" })
                    })
                    .collect();
                let head = proof.take().unwrap_or_default();
                let sep = if head.is_empty() { "" } else { "\n\n" };
                proof = Some(format!("{head}{sep}{}", links.join("\n")));
            }
            edit_ticket(ticket_id, Some(("test_case", test_case_id)), |s, tid| async move {
                let run = NewTestCaseRun { role, status, proof: proof.as_deref(), by, files: Some(&files) };
                svc_tickets::record_test_case_run(&s, ticket_id, &tid.unwrap_or_default(), run)
                    .await
                    .map_err(ToolError::from)
            })
            .await
        }
        .await;
        if done.is_err() {
            discard(&copied).await;
        }
        done
    })
    .await
}

/// Delete a test case permanently (its work-log links are not changed). Returns the updated ticket.
pub async fn delete_test_case(ticket_id: &str, test_case_id: &str) -> ToolResult {
    notify_on_success(edit_ticket(ticket_id, Some(("test_case", test_case_id)), |s, tid| async move {
        svc_tickets::delete_test_case(&s, ticket_id, &tid.unwrap_or_default()).await.map_err(ToolError::from)
    }))
    .await
}

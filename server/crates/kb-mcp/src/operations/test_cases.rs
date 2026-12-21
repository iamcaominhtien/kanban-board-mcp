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
}

/// Turns what a caller sent for a file list into the file objects the board stores.
///
/// A string is a path: the file is copied into the uploads folder (same rules and refusals as a picture in a
/// proof, see `proofs::ingest_attachment`) and described as `POST /uploads/files` would. An object is a file that is
/// already uploaded (`{url: "/uploads/...", ...}`); it is kept, with `id` and `name` filled in when missing.
///
/// # Errors
/// A refused file, an entry that is neither a string nor an object, or an object without an `/uploads/` url.
pub async fn file_objects(label: &str, given: &[Value]) -> Result<Vec<Value>, ToolError> {
    let mut out: Vec<Value> = Vec::with_capacity(given.len());
    let mut copied: Vec<String> = Vec::new();
    let mut folder: Option<Vec<String>> = None;
    for entry in given {
        let one = match entry {
            Value::String(path) => {
                if folder.is_none() {
                    folder = Some(attach_folder().await?.unwrap_or_default());
                }
                let folder = folder.as_deref().unwrap_or_default();
                match proofs::ingest_attachment(path, folder).await {
                    Ok(file) => {
                        copied.extend(file["url"].as_str().map(str::to_string));
                        Ok(file)
                    }
                    Err(err) => Err(ToolError::Value(err.0)),
                }
            }
            Value::Object(file) => object_file(label, file),
            other => {
                Err(ToolError::Value(format!("{label}: each file is a path (text) or a file object, not {other}.")))
            }
        };
        match one {
            Ok(file) => out.push(file),
            Err(err) => {
                // the call is refused as a whole: the copies already made would be orphans
                let dir = kb_files::uploads::get_uploads_dir(false);
                for url in &copied {
                    let _ = tokio::fs::remove_file(dir.join(url.trim_start_matches("/uploads/"))).await;
                }
                return Err(err);
            }
        }
    }
    Ok(out)
}

/// An already uploaded file object, checked and completed (`id`, `name`).
fn object_file(label: &str, file: &serde_json::Map<String, Value>) -> Result<Value, ToolError> {
    let url = file.get("url").and_then(Value::as_str).unwrap_or_default();
    if !url.starts_with("/uploads/") || url.contains("..") {
        return Err(ToolError::Value(format!(
            "{label}: a file object needs a `url` that starts with /uploads/ (got '{url}'). \
             Give a path to attach a file from this computer."
        )));
    }
    let mut file = file.clone();
    let stored = url.trim_start_matches("/uploads/");
    if !file.get("id").is_some_and(Value::is_string) {
        file.insert("id".into(), json!(stored.chars().take(12).collect::<String>()));
    }
    if !file.get("name").is_some_and(Value::is_string) {
        file.insert("name".into(), json!(stored));
    }
    Ok(Value::Object(file))
}

/// The three file lists of a call as file objects.
async fn resolved(files: &CaseFiles) -> Result<CaseFiles, ToolError> {
    let one = |label: &'static str, given: &Option<Vec<Value>>| {
        let given = given.clone();
        async move {
            match given {
                Some(list) => file_objects(label, &list).await.map(Some),
                None => Ok(None),
            }
        }
    };
    Ok(CaseFiles {
        notes: one("notes_files", &files.notes).await?,
        test_data: one("test_data_files", &files.test_data).await?,
        expected: one("expected_files", &files.expected).await?,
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
        let files = resolved(&files).await?;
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
        let files = resolved(&files).await?;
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
                ..TestCaseChanges::default()
            };
            svc_tickets::update_test_case(&s, ticket_id, &tid.unwrap_or_default(), changes)
                .await
                .map_err(ToolError::from)
        })
        .await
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
        let files = match files {
            Some(list) => file_objects("files", &list).await?,
            None => Vec::new(),
        };
        if !files.is_empty() {
            let links: Vec<String> = files
                .iter()
                .map(|f| {
                    let (name, url) = (f["name"].as_str().unwrap_or("file"), f["url"].as_str().unwrap_or_default());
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

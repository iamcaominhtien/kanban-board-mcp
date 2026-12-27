//! The built-in guides ask for a ticket anyone can build from (issue #489): the ticket form in both languages, a
//! criterion that ends with its check, and a question with its options.

use kb_skills::shared_skills::{self, TICKET_FORM};
use kb_skills::{ba_templates, role_skills};

fn shared(name: &str) -> &'static str {
    let (_, _, body) = shared_skills::SKILLS.iter().find(|s| s.0 == name).expect("a shared skill");
    body
}

/// The text with every run of white space as one space, so a phrase may wrap over two lines.
fn flat(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[test]
fn the_ticket_form_has_its_headings_in_both_languages_and_in_order() {
    let guide = shared("working-a-ticket");
    let rows: Vec<String> = TICKET_FORM.iter().map(|(en, vi)| format!("| {en} | {vi} |")).collect();
    let at: Vec<usize> = rows.iter().map(|row| guide.find(row).unwrap_or_else(|| panic!("no {row}"))).collect();
    assert!(at.windows(2).all(|pair| pair[0] < pair[1]), "out of order: {at:?}");
    // the good example uses the same headings, in the same order
    let example = guide.split("```").nth(1).expect("the good example");
    // each is a bullet with its name in bold: plain lines run together on the ticket
    let lines: Vec<&str> =
        example.lines().filter_map(|line| line.strip_prefix("- **")?.split_once(":**")).map(|(head, _)| head).collect();
    assert_eq!(lines, TICKET_FORM.map(|(en, _)| en));
}

#[test]
fn the_pm_guide_names_the_ticket_form() {
    let pm = flat(role_skills::guide("pm").expect("pm"));
    let names = TICKET_FORM.map(|(en, _)| en).join(", ");
    assert!(pm.contains(&names), "{names}");
    assert!(pm.contains("The first ticket is the thinnest slice"));
}

#[test]
fn every_criterion_has_its_check_in_the_field() {
    for guide in [role_skills::guide("ba").expect("ba"), shared("working-a-ticket"), &shared_skills::TICKETS.2] {
        let guide = flat(guide);
        assert!(guide.contains("`<what to do> → <exact result>`"), "the form of a check");
        assert!(guide.contains("field `check`"));
        assert!(!guide.contains("`Check: <what to do>"), "the check is not part of the text");
    }
}

#[test]
fn the_dev_and_the_reviewer_record_what_they_checked() {
    let dev = flat(role_skills::guide("dev").expect("dev"));
    assert!(dev.contains("commit, then check, then record"));
    assert!(dev.contains("record every criterion again"));
    assert!(flat(shared("evidence-and-handover")).contains("commit, then check, then record"));
    assert!(flat(role_skills::guide("reviewer").expect("reviewer")).contains("item='finding' action='add'"));
}

#[test]
fn a_question_has_its_options_and_says_whether_work_stops() {
    let guide = flat(shared("asking-and-writing"));
    for phrase in ["2 to 4 options", "**suggestion**", "what it costs", "Whether the work stops without the answer"] {
        assert!(guide.contains(phrase), "{phrase}");
    }
}

#[test]
fn the_dev_guide_promises_no_check_by_the_board() {
    for guide in [role_skills::guide("dev").expect("dev"), &shared_skills::TICKETS.2] {
        let guide = flat(guide);
        for gone in ["checks the red run", "matches the red run", "`evidence`"] {
            assert!(!guide.contains(gone), "{gone}");
        }
    }
    assert!(
        flat(role_skills::guide("dev").expect("dev"))
            .contains("the red and the green output in your report and in the work log")
    );
}

#[test]
fn the_ba_templates_ask_for_the_same_criterion_as_the_guide() {
    let checklist = flat(&ba_templates::text("quality-checklist").expect("the checklist"));
    assert!(checklist.contains("`<what to do> → <exact result>`, in the criterion's field `check`"));
    assert!(checklist.contains("more than 8 criteria, or about 4 rules"));
    let bugfix = ba_templates::text("bugfix-spec").expect("the bugfix spec");
    assert!(bugfix.contains("Check: <what to do> → <exact result>"));
    let spec = ba_templates::text("feature-spec").expect("the feature spec");
    assert!(spec.contains("Check: <what to do> → <exact result>"));
}

#[test]
fn unfinished_work_is_not_handed_in() {
    assert!(
        flat(shared("working-a-ticket"))
            .contains("still open after two rounds of fixes is not handed in: it stays `in-progress`")
    );
}

#[test]
fn a_subagent_puts_its_question_to_the_lead() {
    assert!(flat(shared("asking-and-writing")).contains("A subagent asks the lead, who asks the person."));
    assert!(flat(role_skills::guide("ba").expect("ba")).contains("the lead asks a person (`ai_run(ask)`)"));
    assert!(!flat(shared("working-together")).contains("anything the ticket does not answer"));
}

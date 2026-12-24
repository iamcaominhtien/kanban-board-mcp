//! Which lines of an idea page changed between two saves, for the diff Activity shows.

use serde_json::{Value, json};

/// Above this many line pairs the middle of the two texts is not compared line by line: all of it reads as replaced.
const MAX_PAIRS: usize = 4_000_000;

/// The changed lines from `from` to `to` in reading order, each `["-", line]` or `["+", line]`. Unchanged and blank
/// lines are left out; nothing is cut.
pub(crate) fn changed_lines(from: &str, to: &str) -> Vec<Value> {
    let lines = |text: &str| -> Vec<String> {
        text.lines().filter(|line| !line.trim().is_empty()).map(str::to_string).collect()
    };
    let (old, new) = (lines(from), lines(to));
    let start = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let end = old[start..].iter().rev().zip(new[start..].iter().rev()).take_while(|(a, b)| a == b).count();
    let (old, new) = (&old[start..old.len() - end], &new[start..new.len() - end]);
    let (rows, cols) = (old.len(), new.len());
    let removed = |line: &String| json!(["-", line]);
    let added = |line: &String| json!(["+", line]);
    if rows.saturating_mul(cols) > MAX_PAIRS {
        return old.iter().map(removed).chain(new.iter().map(added)).collect();
    }
    // common[i][j]: how many lines `old[i..]` and `new[j..]` share, in order
    let at = |i: usize, j: usize| i * (cols + 1) + j;
    let mut common = vec![0u32; (rows + 1) * (cols + 1)];
    for i in (0..rows).rev() {
        for j in (0..cols).rev() {
            common[at(i, j)] = if old[i] == new[j] {
                common[at(i + 1, j + 1)] + 1
            } else {
                common[at(i + 1, j)].max(common[at(i, j + 1)])
            };
        }
    }
    let mut out = Vec::new();
    let (mut i, mut j) = (0, 0);
    while i < rows || j < cols {
        if i < rows && j < cols && old[i] == new[j] {
            (i, j) = (i + 1, j + 1);
        } else if i < rows && (j == cols || common[at(i + 1, j)] >= common[at(i, j + 1)]) {
            out.push(removed(&old[i]));
            i += 1;
        } else {
            out.push(added(&new[j]));
            j += 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shown(from: &str, to: &str) -> String {
        changed_lines(from, to)
            .iter()
            .map(|line| format!("{}{}", line[0].as_str().unwrap(), line[1].as_str().unwrap()))
            .collect::<Vec<_>>()
            .join("|")
    }

    #[test]
    fn only_the_changed_lines_are_told_however_far_down_they_are() {
        let old: Vec<String> = (1..=40).map(|n| format!("line {n} of a page that is long enough to be cut")).collect();
        let mut new = old.clone();
        new[29] = "line 30, changed".to_string();
        new.insert(35, "a line added after 35".to_string());
        new.remove(38);
        assert_eq!(
            shown(&old.join("\n"), &new.join("\n\n")),
            "-line 30 of a page that is long enough to be cut|+line 30, changed|+a line added after 35\
             |-line 38 of a page that is long enough to be cut"
        );
    }

    #[test]
    fn an_empty_side_is_all_added_or_all_removed() {
        assert_eq!(shown("", "a\nb"), "+a|+b");
        assert_eq!(shown("a\nb", ""), "-a|-b");
        assert_eq!(shown("same", "same"), "");
    }
}

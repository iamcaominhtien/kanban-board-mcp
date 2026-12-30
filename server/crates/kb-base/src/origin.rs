//! Whether a request comes from a page of this computer, so that a website cannot use what only the person may.

/// `urlparse(origin).hostname or ""`: the host of an origin, lower case, as Python's `urllib.parse` reads it. `None`
/// where `urlparse` raises (a bracket with no partner, or a bracketed host that is not an address).
fn origin_hostname(origin: &str) -> Option<String> {
    // `urlsplit` drops leading control characters and spaces, and tabs and line breaks anywhere
    let url: String =
        origin.trim_start_matches(|c: char| c <= ' ').chars().filter(|c| !matches!(c, '\t' | '\r' | '\n')).collect();
    let mut rest = url.as_str();
    if let Some(colon) = rest.find(':') {
        let scheme = &rest[..colon];
        let valid = scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
            && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c));
        if colon > 0 && valid {
            rest = &rest[colon + 1..];
        }
    }
    let Some(after) = rest.strip_prefix("//") else { return Some(String::new()) };
    let end = after.find(['/', '?', '#']).unwrap_or(after.len());
    let netloc = &after[..end];
    if netloc.contains('[') != netloc.contains(']') {
        return None;
    }
    let hostinfo = netloc.rsplit_once('@').map_or(netloc, |(_, host)| host);
    let hostname = match hostinfo.split_once('[') {
        Some((_, bracketed)) => {
            let host = bracketed.split_once(']').map_or(bracketed, |(host, _)| host);
            if host.parse::<std::net::Ipv6Addr>().is_err() {
                return None;
            }
            host
        }
        None => hostinfo.split_once(':').map_or(hostinfo, |(host, _)| host),
    };
    Some(hostname.to_lowercase())
}

/// Whether `origin`, the `Origin` header, is absent or a page of this computer: a loopback address, or `null` and
/// `file://`, which the desktop app sends for the pages it loads from files.
pub fn local_page(origin: Option<&str>) -> bool {
    let Some(origin) = origin else { return true };
    if origin == "null" || origin == "file://" {
        return true;
    }
    origin_hostname(origin).is_some_and(|name| ["127.0.0.1", "localhost", "::1"].contains(&name.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urlparse_hostname() {
        assert_eq!(origin_hostname("http://user:pw@Example.COM:80/x?y#z").as_deref(), Some("example.com"));
        assert_eq!(origin_hostname("http://localhost@evil.example").as_deref(), Some("evil.example"));
        assert_eq!(origin_hostname("//host").as_deref(), Some("host"));
        assert_eq!(origin_hostname("host:80").as_deref(), Some(""));
        assert_eq!(origin_hostname("http://[::1]:8080").as_deref(), Some("::1"));
        assert_eq!(origin_hostname("http://[::1").as_deref(), None);
    }
}

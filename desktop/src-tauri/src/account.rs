//! Requests to the mozkantracker site on behalf of a signed-in account.
//!
//! They go through Rust because the site sends no CORS headers: only its own
//! pages and this app can reach the account endpoints. The frontend can call
//! nothing but the fixed list below, always on the site itself.

use reqwest::{header, Method};
use serde::{Deserialize, Serialize};

const SITE: &str = "https://watch.mozkan.com.tr";
const REV_HEADER: &str = "x-sync-rev";
const USER_HEADER: &str = "x-sync-user";

#[derive(Deserialize)]
pub struct AccountRequest {
    method: String,
    path: String,
    token: Option<String>,
    user: Option<String>,
    rev: Option<u64>,
    body: Option<String>,
}

#[derive(Serialize)]
pub struct AccountReply {
    status: u16,
    rev: Option<String>,
    body: String,
}

fn allowed(method: &str, path: &str) -> Option<Method> {
    match (method, path) {
        ("GET", "/api/account" | "/api/sync" | "/api/cover" | "/api/avatar") => Some(Method::GET),
        ("PUT", "/api/sync") => Some(Method::PUT),
        ("POST", "/api/auth/device/code" | "/api/auth/device/token" | "/api/auth/sign-out") => {
            Some(Method::POST)
        }
        _ => None,
    }
}

/// Debug builds can talk to a local copy of the site.
fn site() -> String {
    #[cfg(debug_assertions)]
    if let Ok(url) = std::env::var("MOZKANTRACKER_SITE_URL") {
        return url;
    }
    SITE.into()
}

pub async fn request(input: AccountRequest) -> Result<AccountReply, String> {
    let method = allowed(&input.method, &input.path).ok_or("Geçersiz hesap isteği.")?;
    let mut request = crate::net::client()
        .request(method, format!("{}{}", site(), input.path))
        .header(header::ACCEPT, "application/json");
    if let Some(token) = &input.token {
        request = request.bearer_auth(token);
    }
    if let Some(user) = &input.user {
        request = request.header(USER_HEADER, user);
    }
    if let Some(rev) = input.rev {
        request = request.header(REV_HEADER, rev);
    }
    if let Some(body) = input.body {
        request = request
            .header(header::CONTENT_TYPE, "application/json")
            .body(body);
    }
    // The error text could carry the address; the frontend only needs to know it failed.
    let response = request
        .send()
        .await
        .map_err(|_| "Sunucuya ulaşılamadı.".to_string())?;
    let status = response.status().as_u16();
    let rev = response
        .headers()
        .get(REV_HEADER)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    let body = response
        .text()
        .await
        .map_err(|_| "Sunucu yanıtı okunamadı.".to_string())?;
    Ok(AccountReply { status, rev, body })
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn only_known_account_endpoints_are_reachable() {
        assert!(allowed("GET", "/api/sync").is_some());
        assert!(allowed("PUT", "/api/sync").is_some());
        assert!(allowed("GET", "/api/cover").is_some());
        assert!(allowed("PUT", "/api/cover").is_none());
        assert!(allowed("POST", "/api/auth/device/code").is_some());
        assert!(allowed("POST", "/api/auth/delete-user").is_none());
        assert!(allowed("GET", "/api/sync/../account").is_none());
        assert!(allowed("GET", "@evil.example/").is_none());
        assert!(allowed("DELETE", "/api/sync").is_none());
    }
}

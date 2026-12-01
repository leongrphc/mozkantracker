use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use md5::{Digest, Md5};
use serde_json::Value;
use tauri::Manager;
use tokio::sync::Mutex;

const CACHE_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const REQUEST_GAP: Duration = Duration::from_millis(100);
const DEFAULT_PROXY_URL: &str = "https://mozkantracker.vercel.app/api/tmdb";

static LAST_REQUEST: OnceLock<Mutex<Instant>> = OnceLock::new();

fn validate_path(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.contains("..") {
        return Err("geçersiz TMDB yolu".into());
    }
    Ok(())
}

fn cache_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_cache_dir().ok().map(|dir| dir.join("tmdb"))
}

fn cache_file(
    app: &tauri::AppHandle,
    namespace: &str,
    path: &str,
    params: &BTreeMap<String, String>,
) -> Option<PathBuf> {
    let mut hasher = Md5::new();
    hasher.update(namespace.as_bytes());
    hasher.update(path.as_bytes());
    for (key, value) in params {
        hasher.update(key.as_bytes());
        hasher.update(value.as_bytes());
    }
    let name = hex::encode(hasher.finalize());
    let dir = cache_dir(app)?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join(format!("{name}.json")))
}

fn cache_read(file: &PathBuf) -> Option<Value> {
    let raw = std::fs::read(file).ok()?;
    let entry: Value = serde_json::from_slice(&raw).ok()?;
    let at = entry.get("at")?.as_u64()?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    if now.saturating_sub(at) > CACHE_TTL.as_secs() {
        return None;
    }
    entry.get("data").cloned()
}

fn cache_write(file: &PathBuf, data: &Value) {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let entry = serde_json::json!({"at": now, "data": data});
    let _ = std::fs::write(file, serde_json::to_vec(&entry).unwrap_or_default());
}

pub async fn request(
    app: &tauri::AppHandle,
    key: String,
    path: String,
    params: BTreeMap<String, String>,
) -> Result<Value, String> {
    validate_path(&path)?;

    let direct_key = if key.trim().is_empty() {
        option_env!("TMDB_API_KEY")
            .unwrap_or_default()
            .trim()
            .to_string()
    } else {
        key.trim().to_string()
    };

    let namespace = if direct_key.is_empty() {
        "proxy"
    } else {
        direct_key.as_str()
    };

    let file = cache_file(app, namespace, &path, &params);
    if let Some(file) = &file {
        if let Some(data) = cache_read(file) {
            return Ok(data);
        }
    }

    {
        let guard = LAST_REQUEST
            .get_or_init(|| Mutex::new(Instant::now()))
            .lock()
            .await;
        let elapsed = guard.elapsed();
        if elapsed < REQUEST_GAP {
            tokio::time::sleep(REQUEST_GAP - elapsed).await;
        }
    }
    *LAST_REQUEST
        .get_or_init(|| Mutex::new(Instant::now()))
        .lock()
        .await = Instant::now();

    let request = if direct_key.is_empty() {
        crate::net::client()
            .get(DEFAULT_PROXY_URL)
            .header(reqwest::header::ACCEPT, "application/json")
            .query(&[("path", path.as_str())])
            .query(&params)
    } else {
        let is_bearer = direct_key.len() > 40 || direct_key.starts_with("eyJ");
        let url = format!("https://api.themoviedb.org/3{path}");
        let mut req = crate::net::client().get(&url);
        if is_bearer {
            req = req
                .bearer_auth(&direct_key)
                .header(reqwest::header::ACCEPT, "application/json")
                .query(&params);
        } else {
            req = req.query(&params).query(&[("api_key", direct_key)]);
        }
        req
    };

    let response = request.send().await.map_err(|e| format!("TMDB {e}"))?;
    if !response.status().is_success() {
        return Err(format!("TMDB {}", response.status()));
    }
    let data: Value = response
        .json()
        .await
        .map_err(|e| format!("TMDB yanıtı okunamadı: {e}"))?;
    if let Some(file) = file {
        cache_write(&file, &data);
    }
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::validate_path;

    #[test]
    fn rejects_invalid_tmdb_paths() {
        assert!(validate_path("/trending/all/week").is_ok());
        assert!(validate_path("trending/all/week").is_err());
        assert!(validate_path("/movie/../account").is_err());
    }
}

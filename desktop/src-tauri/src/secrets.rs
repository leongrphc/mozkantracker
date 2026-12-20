//! Secrets (the GitHub token for Gist sync) in the operating system's
//! credential store: Windows Credential Manager, the macOS and iOS Keychain.
//!
//! Linux and Android have no store that works everywhere without extra system
//! services, so there `available()` is false and the frontend keeps the token
//! where it kept it before (local storage).

// Yalnızca anahtar zinciri olan platformlarda kullanılır (Linux'ta "kullanılmıyor" uyarısı vermesin).
#[cfg(any(windows, target_os = "macos", target_os = "ios"))]
const SERVICE: &str = "com.mozkantracker.desktop";

/// Account names come from the frontend: keep them short and plain so they
/// cannot address another application's entries.
pub fn valid_account(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 128
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ':'))
}

fn check(account: &str) -> Result<(), String> {
    if valid_account(account) {
        Ok(())
    } else {
        Err("Geçersiz anahtar adı.".into())
    }
}

#[cfg(any(windows, target_os = "macos", target_os = "ios"))]
mod store {
    use keyring::{Entry, Error};

    fn entry(account: &str) -> Result<Entry, String> {
        Entry::new(super::SERVICE, account).map_err(|e| e.to_string())
    }

    pub fn get(account: &str) -> Result<Option<String>, String> {
        match entry(account)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn set(account: &str, value: &str) -> Result<(), String> {
        entry(account)?
            .set_password(value)
            .map_err(|e| e.to_string())
    }

    pub fn delete(account: &str) -> Result<(), String> {
        match entry(account)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "ios")))]
mod store {
    const UNSUPPORTED: &str = "Bu sistemde anahtar zinciri yok.";

    pub fn get(_account: &str) -> Result<Option<String>, String> {
        Err(UNSUPPORTED.into())
    }

    pub fn set(_account: &str, _value: &str) -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }

    pub fn delete(_account: &str) -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

pub fn available() -> bool {
    cfg!(any(windows, target_os = "macos", target_os = "ios"))
}

pub fn get(account: &str) -> Result<Option<String>, String> {
    check(account)?;
    store::get(account)
}

pub fn set(account: &str, value: &str) -> Result<(), String> {
    check(account)?;
    if value.is_empty() || value.len() > 4096 {
        return Err("Geçersiz değer.".into());
    }
    store::set(account, value)
}

pub fn delete(account: &str) -> Result<(), String> {
    check(account)?;
    store::delete(account)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn account_names_stay_plain() {
        assert!(valid_account(
            "mozkantracker.desktop.gist_sync::p-123.token"
        ));
        assert!(!valid_account(""));
        assert!(!valid_account("a b"));
        assert!(!valid_account("../x"));
        assert!(!valid_account(&"a".repeat(129)));
    }

    #[test]
    fn rejects_bad_input_before_touching_the_store() {
        assert!(get("bad name").is_err());
        assert!(set("ok", "").is_err());
        assert!(set("ok", &"x".repeat(5000)).is_err());
        assert!(delete("").is_err());
    }
}

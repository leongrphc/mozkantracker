use serde_json::json;
use std::io::{Read, Write};
use std::sync::Mutex;

#[cfg(windows)]
type IpcStream = std::fs::File;
#[cfg(unix)]
type IpcStream = std::os::unix::net::UnixStream;

static CONNECTION: Mutex<Option<IpcStream>> = Mutex::new(None);

pub fn encode_ipc_frame(opcode: u32, payload: &str) -> Vec<u8> {
    let bytes = payload.as_bytes();
    let mut out = Vec::with_capacity(8 + bytes.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
    out
}

#[cfg(windows)]
fn open_ipc_socket() -> Option<IpcStream> {
    for i in 0..10 {
        let path = format!(r"\\.\pipe\discord-ipc-{i}");
        if let Ok(file) = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
        {
            return Some(file);
        }
    }
    None
}

#[cfg(unix)]
fn open_ipc_socket() -> Option<IpcStream> {
    let base_dirs = [
        std::env::var("XDG_RUNTIME_DIR").ok(),
        std::env::var("TMPDIR").ok(),
        std::env::var("TMP").ok(),
        Some("/tmp".to_string()),
    ];
    for dir in base_dirs.into_iter().flatten() {
        let trimmed = dir.trim_end_matches('/');
        for i in 0..10 {
            let path = format!("{trimmed}/discord-ipc-{i}");
            if let Ok(stream) = std::os::unix::net::UnixStream::connect(&path) {
                let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(400)));
                let _ = stream.set_write_timeout(Some(std::time::Duration::from_millis(400)));
                return Some(stream);
            }
        }
    }
    None
}

fn send_frame(stream: &mut IpcStream, opcode: u32, payload: &str) -> std::io::Result<()> {
    let frame = encode_ipc_frame(opcode, payload);
    stream.write_all(&frame)?;
    stream.flush()?;
    let mut hdr = [0u8; 8];
    if stream.read_exact(&mut hdr).is_ok() {
        let len = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]) as usize;
        if len > 0 && len <= 65536 {
            let mut buf = vec![0u8; len];
            let _ = stream.read_exact(&mut buf);
        }
    }
    Ok(())
}

fn connect_and_handshake(client_id: &str) -> Option<IpcStream> {
    let mut stream = open_ipc_socket()?;
    let hs = json!({ "v": 1, "client_id": client_id }).to_string();
    if send_frame(&mut stream, 0, &hs).is_err() {
        return None;
    }
    Some(stream)
}

pub fn set_activity(
    client_id: &str,
    details: &str,
    state_text: &str,
    start_ts: Option<i64>,
    end_ts: Option<i64>,
) {
    let Ok(mut guard) = CONNECTION.lock() else {
        return;
    };

    let mut timestamps = serde_json::Map::new();
    if let Some(s) = start_ts {
        timestamps.insert("start".into(), json!(s));
    }
    if let Some(e) = end_ts {
        timestamps.insert("end".into(), json!(e));
    }

    let mut activity = serde_json::Map::new();
    activity.insert("details".into(), json!(details));
    if !state_text.is_empty() {
        activity.insert("state".into(), json!(state_text));
    }
    if !timestamps.is_empty() {
        activity.insert("timestamps".into(), serde_json::Value::Object(timestamps));
    }

    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": serde_json::Value::Object(activity),
        },
        "nonce": format!("{}", std::process::id()),
    })
    .to_string();

    if let Some(stream) = guard.as_mut() {
        if send_frame(stream, 1, &payload).is_ok() {
            return;
        }
        *guard = None;
    }

    if let Some(mut fresh) = connect_and_handshake(client_id) {
        if send_frame(&mut fresh, 1, &payload).is_ok() {
            *guard = Some(fresh);
        }
    }
}

pub fn clear_activity() {
    let Ok(mut guard) = CONNECTION.lock() else {
        return;
    };
    if let Some(mut stream) = guard.take() {
        let payload = json!({
            "cmd": "SET_ACTIVITY",
            "args": { "pid": std::process::id() },
            "nonce": format!("{}-clear", std::process::id()),
        })
        .to_string();
        let _ = send_frame(&mut stream, 1, &payload);
    }
}

#[cfg(test)]
mod tests {
    use super::encode_ipc_frame;

    #[test]
    fn encodes_ipc_frame_header() {
        let frame = encode_ipc_frame(0, "{}");
        assert_eq!(&frame[0..4], &[0, 0, 0, 0]);
        assert_eq!(&frame[4..8], &[2, 0, 0, 0]);
        assert_eq!(&frame[8..], b"{}");

        let frame1 = encode_ipc_frame(1, "abc");
        assert_eq!(&frame1[0..4], &[1, 0, 0, 0]);
        assert_eq!(&frame1[4..8], &[3, 0, 0, 0]);
        assert_eq!(&frame1[8..], b"abc");
    }
}

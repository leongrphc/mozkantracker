//! Hands the player the audio of the segments passing through the proxy, so it
//! can line subtitles up with the speech. Nothing extra is downloaded: the
//! read-ahead already holds each segment, only its audio is copied out.
//!
//! WebKit's own HLS player (iPhone) gives the page no access to the sound at
//! all, so this is the only way there; the desktop app uses the same path.

use std::collections::{HashMap, HashSet, VecDeque};
use std::time::{Duration, Instant};

use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyIvInit};
use url::Url;

type Aes128CbcDec = cbc::Decryptor<aes::Aes128>;

/// Nobody asked for audio in this long: stop copying it.
const IDLE: Duration = Duration::from_secs(20);
const MAX_QUEUED: usize = 48;
const MAX_KNOWN: usize = 60_000;

#[derive(Clone, Debug, PartialEq)]
pub struct Encryption {
    pub key_url: String,
    pub iv: [u8; 16],
}

/// Where a segment sits in the film and what is needed to read it.
#[derive(Clone, Debug, PartialEq)]
pub struct SegmentInfo {
    /// The stream URL the player opened (the master playlist, when there is one).
    pub root: String,
    pub start: f64,
    pub encryption: Option<Encryption>,
    pub init_url: Option<String>,
}

pub struct AudioChunk {
    pub start: f64,
    pub bytes: Vec<u8>,
}

#[derive(Default)]
pub struct SpeechTap {
    /// Playlist URL -> the stream URL it belongs to.
    roots: HashMap<String, String>,
    segments: HashMap<String, SegmentInfo>,
    wanted: Option<(String, Instant)>,
    seen: HashSet<String>,
    queue: VecDeque<AudioChunk>,
}

impl SpeechTap {
    /// Notes a playlist the player loaded: variants of a master, or segments.
    pub fn remember(&mut self, requested: &str, manifest: &str, base: &Url) {
        let root = self
            .roots
            .get(requested)
            .cloned()
            .unwrap_or_else(|| requested.to_string());
        if !manifest.contains("#EXTINF") {
            if self.roots.len() > 2_000 {
                self.roots.clear();
            }
            for child in child_playlists(manifest, base) {
                self.roots.insert(child, root.clone());
            }
            return;
        }
        let found = segment_timeline(manifest, base, &root);
        if self.segments.len() + found.len() > MAX_KNOWN {
            self.segments.clear();
        }
        self.segments.extend(found);
    }

    /// The player asks for the audio of this stream. A new stream, or a player
    /// that was just opened (`fresh`) and has heard nothing yet, starts clean.
    pub fn want(&mut self, root: &str, fresh: bool) {
        if fresh || self.wanted.as_ref().is_none_or(|(r, _)| r != root) {
            self.queue.clear();
            self.seen.clear();
        }
        self.wanted = Some((root.to_string(), Instant::now()));
    }

    /// Claims a downloaded segment for copying; `None` when it is not needed.
    pub fn claim(&mut self, url: &str) -> Option<SegmentInfo> {
        let (root, asked) = self.wanted.as_ref()?;
        let info = self.segments.get(url)?;
        if asked.elapsed() > IDLE || &info.root != root || !self.seen.insert(url.to_string()) {
            return None;
        }
        Some(info.clone())
    }

    pub fn push(&mut self, root: &str, start: f64, bytes: Vec<u8>) {
        if self.wanted.as_ref().is_none_or(|(r, _)| r != root) {
            return;
        }
        self.queue.push_back(AudioChunk { start, bytes });
        while self.queue.len() > MAX_QUEUED {
            self.queue.pop_front();
        }
    }

    pub fn next(&mut self) -> Option<AudioChunk> {
        self.queue.pop_front()
    }
}

fn attribute<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let at = line.find(&format!("{name}="))? + name.len() + 1;
    let rest = &line[at..];
    match rest.strip_prefix('"') {
        Some(quoted) => quoted.split('"').next(),
        None => rest.split(',').next(),
    }
}

fn child_playlists(manifest: &str, base: &Url) -> Vec<String> {
    manifest
        .lines()
        .map(str::trim)
        .filter_map(|line| {
            if line.starts_with("#EXT-X-MEDIA:") {
                attribute(line, "URI")
            } else if line.is_empty() || line.starts_with('#') {
                None
            } else {
                Some(line)
            }
        })
        .filter_map(|uri| base.join(uri).ok())
        .map(|u| u.as_str().to_string())
        .collect()
}

/// Start time, key and init segment of every segment. Byte-range playlists are
/// skipped, as the read-ahead does.
fn segment_timeline(manifest: &str, base: &Url, root: &str) -> Vec<(String, SegmentInfo)> {
    if manifest.contains("#EXT-X-BYTERANGE") {
        return Vec::new();
    }
    let mut out = Vec::new();
    let (mut start, mut duration, mut sequence) = (0f64, 0f64, 0u64);
    let mut key: Option<(String, Option<[u8; 16]>)> = None;
    let mut init_url = None;
    let mut unreadable = false;
    for line in manifest.lines().map(str::trim) {
        if let Some(v) = line.strip_prefix("#EXTINF:") {
            duration = v
                .split(',')
                .next()
                .and_then(|d| d.trim().parse().ok())
                .unwrap_or(0.0);
        } else if let Some(v) = line.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") {
            sequence = v.trim().parse().unwrap_or(0);
        } else if line.starts_with("#EXT-X-KEY:") {
            let method = attribute(line, "METHOD").unwrap_or("NONE");
            unreadable = !matches!(method, "NONE" | "AES-128");
            key = (method == "AES-128")
                .then(|| attribute(line, "URI"))
                .flatten()
                .and_then(|uri| base.join(uri).ok())
                .map(|url| {
                    let iv = attribute(line, "IV")
                        .map(|v| v.trim_start_matches("0x").trim_start_matches("0X"))
                        .and_then(|v| u128::from_str_radix(v, 16).ok())
                        .map(u128::to_be_bytes);
                    (url.as_str().to_string(), iv)
                });
        } else if line.starts_with("#EXT-X-MAP:") {
            init_url = attribute(line, "URI")
                .and_then(|uri| base.join(uri).ok())
                .map(|u| u.as_str().to_string());
        } else if !line.is_empty() && !line.starts_with('#') {
            if let (Ok(url), false) = (base.join(line), unreadable) {
                out.push((
                    url.as_str().to_string(),
                    SegmentInfo {
                        root: root.to_string(),
                        start,
                        encryption: key.as_ref().map(|(key_url, iv)| Encryption {
                            key_url: key_url.clone(),
                            iv: iv.unwrap_or_else(|| u128::from(sequence).to_be_bytes()),
                        }),
                        init_url: init_url.clone(),
                    },
                ));
            }
            start += duration;
            duration = 0.0;
            sequence += 1;
        }
    }
    out
}

pub fn decrypt(data: &[u8], key: &[u8], iv: &[u8; 16]) -> Option<Vec<u8>> {
    Aes128CbcDec::new_from_slices(key, iv)
        .ok()?
        .decrypt_padded_vec_mut::<Pkcs7>(data)
        .ok()
}

/// The segment's audio as a plain AAC/MP3 stream, and how many seconds after
/// the picture it starts.
pub fn extract_audio(init: Option<&[u8]>, segment: &[u8]) -> Option<(Vec<u8>, f64)> {
    match init {
        Some(init) => mp4_audio(init, segment),
        None => ts_audio(segment).or_else(|| mp4_audio(segment, segment)),
    }
    .filter(|(audio, _)| !audio.is_empty())
}

// ---------------------------------------------------------------- MPEG-TS

const TS_PACKET: usize = 188;

fn ts_audio(data: &[u8]) -> Option<(Vec<u8>, f64)> {
    // Some hosts hide the stream behind a fake image header.
    let sync = (0..data.len().min(64 * 1024))
        .find(|&i| (0..3).all(|n| data.get(i + n * TS_PACKET) == Some(&0x47)))?;
    let (mut pmt, mut audio_pid, mut video_pid) = (None, None, None);
    let (mut audio_pts, mut video_pts) = (None, None);
    let mut out = Vec::new();
    for p in data[sync..].as_chunks::<TS_PACKET>().0 {
        if p[0] != 0x47 {
            break;
        }
        let begins = p[1] & 0x40 != 0;
        let pid = u16::from(p[1] & 0x1F) << 8 | u16::from(p[2]);
        let mut at = 4;
        if p[3] & 0x20 != 0 {
            at += 1 + usize::from(p[4]);
        }
        if p[3] & 0x10 == 0 || at >= TS_PACKET {
            continue;
        }
        let payload = &p[at..];
        if pid == 0 && begins {
            pmt = pmt.or_else(|| program_map_pid(payload));
        } else if Some(pid) == pmt && begins && audio_pid.is_none() {
            (audio_pid, video_pid) = elementary_pids(payload);
        } else if Some(pid) == audio_pid {
            if begins {
                if let Some((pts, body)) = pes(payload) {
                    audio_pts = audio_pts.or(pts);
                    out.extend_from_slice(body);
                }
            } else if audio_pts.is_some() {
                out.extend_from_slice(payload);
            }
        } else if Some(pid) == video_pid && begins && video_pts.is_none() {
            video_pts = pes(payload).and_then(|(pts, _)| pts);
        }
    }
    let delta = match (audio_pts, video_pts) {
        (Some(a), Some(v)) => sane_delta(a - v),
        _ => 0.0,
    };
    Some((out, delta))
}

/// A gap of minutes between sound and picture is a broken clock, not a delay.
fn sane_delta(delta: f64) -> f64 {
    if delta.abs() < 5.0 {
        delta
    } else {
        0.0
    }
}

fn section(payload: &[u8]) -> Option<&[u8]> {
    let s = payload.get(1 + usize::from(*payload.first()?)..)?;
    let len = usize::from(s.get(1)? & 0x0F) << 8 | usize::from(*s.get(2)?);
    // Without the CRC; a section spilling into the next packet is cut short.
    s.get(..(3 + len).saturating_sub(4).min(s.len()))
}

fn program_map_pid(payload: &[u8]) -> Option<u16> {
    section(payload)?
        .get(8..)?
        .as_chunks::<4>()
        .0
        .iter()
        .find(|e| e[0] != 0 || e[1] != 0)
        .map(|e| u16::from(e[2] & 0x1F) << 8 | u16::from(e[3]))
}

fn elementary_pids(payload: &[u8]) -> (Option<u16>, Option<u16>) {
    let (mut audio, mut video) = (None, None);
    let Some(s) = section(payload).filter(|s| s.len() >= 12) else {
        return (None, None);
    };
    let mut at = 12 + (usize::from(s[10] & 0x0F) << 8 | usize::from(s[11]));
    while let Some(e) = s.get(at..at + 5) {
        let pid = u16::from(e[1] & 0x1F) << 8 | u16::from(e[2]);
        match e[0] {
            0x03 | 0x04 | 0x0F => audio = audio.or(Some(pid)),
            0x01 | 0x02 | 0x1B | 0x24 => video = video.or(Some(pid)),
            _ => {}
        }
        at += 5 + (usize::from(e[3] & 0x0F) << 8 | usize::from(e[4]));
    }
    (audio, video)
}

fn pes(payload: &[u8]) -> Option<(Option<f64>, &[u8])> {
    if !payload.starts_with(&[0, 0, 1]) || payload.len() < 9 {
        return None;
    }
    let body = payload.get(9 + usize::from(payload[8])..)?;
    let pts = (payload[7] & 0x80 != 0)
        .then(|| payload.get(9..14))
        .flatten()
        .map(|b| {
            let ticks = u64::from(b[0] >> 1 & 7) << 30
                | u64::from(b[1]) << 22
                | u64::from(b[2] >> 1) << 15
                | u64::from(b[3]) << 7
                | u64::from(b[4] >> 1);
            ticks as f64 / 90_000.0
        });
    Some((pts, body))
}

// --------------------------------------------------------- fragmented MP4

fn be32(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(b.get(at..at + 4)?.try_into().ok()?))
}

/// (type, position of the box, its body) of every box in `data`.
fn boxes(data: &[u8]) -> Vec<(&[u8], usize, &[u8])> {
    let mut out = Vec::new();
    let mut at = 0;
    while let (Some(size), Some(kind)) = (be32(data, at), data.get(at + 4..at + 8)) {
        let (head, size) = match size {
            0 => (8, data.len() - at),
            1 => match (be32(data, at + 8), be32(data, at + 12)) {
                (Some(0), Some(low)) => (16, low as usize),
                _ => break,
            },
            n => (8, n as usize),
        };
        let Some(body) = data.get(at + head..at + size.max(head)) else {
            break;
        };
        out.push((kind, at, body));
        at += size.max(head);
    }
    out
}

fn child<'a>(data: &'a [u8], path: &[&[u8; 4]]) -> Option<&'a [u8]> {
    path.iter().try_fold(data, |body, name| {
        boxes(body)
            .into_iter()
            .find(|(kind, _, _)| kind == &name.as_slice())
            .map(|(_, _, b)| b)
    })
}

struct Mp4Track {
    id: u32,
    timescale: f64,
    default_size: u32,
    /// ADTS header fields of an AAC track: (frequency index, channels).
    aac: Option<(u8, u8)>,
    video: bool,
}

fn mp4_tracks(init: &[u8]) -> Vec<Mp4Track> {
    let Some(moov) = child(init, &[b"moov"]) else {
        return Vec::new();
    };
    let long = |full: &[u8]| full.first() == Some(&1);
    let defaults: HashMap<u32, u32> = child(moov, &[b"mvex"])
        .map(boxes)
        .unwrap_or_default()
        .into_iter()
        .filter(|(kind, _, _)| *kind == b"trex")
        .filter_map(|(_, _, b)| Some((be32(b, 4)?, be32(b, 16)?)))
        .collect();
    boxes(moov)
        .into_iter()
        .filter(|(kind, _, _)| *kind == b"trak")
        .filter_map(|(_, _, trak)| {
            let tkhd = child(trak, &[b"tkhd"])?;
            let id = be32(tkhd, if long(tkhd) { 20 } else { 12 })?;
            let mdhd = child(trak, &[b"mdia", b"mdhd"])?;
            let timescale = be32(mdhd, if long(mdhd) { 20 } else { 12 })?;
            let handler = child(trak, &[b"mdia", b"hdlr"])?.get(8..12)?;
            let stsd = child(trak, &[b"mdia", b"minf", b"stbl", b"stsd"])?;
            Some(Mp4Track {
                id,
                timescale: f64::from(timescale.max(1)),
                default_size: defaults.get(&id).copied().unwrap_or(0),
                aac: (handler == b"soun").then(|| aac_config(stsd)).flatten(),
                video: handler == b"vide",
            })
        })
        .collect()
}

fn aac_config(stsd: &[u8]) -> Option<(u8, u8)> {
    let entry = child(stsd.get(8..)?, &[b"mp4a"])?;
    let esds = child(entry.get(28..)?, &[b"esds"])?;
    // DecoderSpecificInfo: tag 5, a 1-4 byte length, then the config itself.
    let mut walk = 4;
    let at = loop {
        let tag = esds.get(walk)?;
        let mut body = walk + 1;
        while esds.get(body)? & 0x80 != 0 {
            body += 1;
        }
        body += 1;
        walk = match tag {
            3 => {
                let flags = *esds.get(body + 2)?;
                body + 3
                    + if flags & 0x80 != 0 { 2 } else { 0 }
                    + if flags & 0x40 != 0 {
                        1 + usize::from(*esds.get(body + 3)?)
                    } else {
                        0
                    }
                    + if flags & 0x20 != 0 { 2 } else { 0 }
            }
            4 => body + 13,
            5 => break body,
            _ => return None,
        };
    };
    let (a, b) = (*esds.get(at)?, *esds.get(at + 1)?);
    let frequency = (a & 7) << 1 | b >> 7;
    // Index 15 means an explicit frequency, which ADTS cannot express.
    (frequency < 13).then_some((frequency, b >> 3 & 0x0F))
}

fn mp4_audio(init: &[u8], segment: &[u8]) -> Option<(Vec<u8>, f64)> {
    let tracks = mp4_tracks(init);
    let (mut audio_at, mut video_at) = (None, None);
    let mut out = Vec::new();
    for (kind, moof_at, moof) in boxes(segment) {
        if kind != b"moof" {
            continue;
        }
        for (_, _, traf) in boxes(moof).into_iter().filter(|(k, _, _)| *k == b"traf") {
            let Some(tfhd) = child(traf, &[b"tfhd"]) else {
                continue;
            };
            let Some(track) = tracks.iter().find(|t| Some(t.id) == be32(tfhd, 4)) else {
                continue;
            };
            let decode_time = child(traf, &[b"tfdt"]).and_then(|b| {
                let ticks = if b.first() == Some(&1) {
                    f64::from(be32(b, 4)?) * 4_294_967_296.0 + f64::from(be32(b, 8)?)
                } else {
                    f64::from(be32(b, 4)?)
                };
                Some(ticks / track.timescale)
            });
            if track.video {
                video_at = video_at.or(decode_time);
            }
            let Some(aac) = track.aac else { continue };
            audio_at = audio_at.or(decode_time);
            let flags = be32(tfhd, 0)? & 0x00FF_FFFF;
            let mut at = 8;
            let mut base = moof_at;
            if flags & 1 != 0 {
                base = be32(tfhd, at + 4)? as usize;
                at += 8;
            }
            at += if flags & 2 != 0 { 4 } else { 0 } + if flags & 8 != 0 { 4 } else { 0 };
            let default_size = if flags & 0x10 != 0 {
                be32(tfhd, at)?
            } else {
                track.default_size
            };
            for (_, _, trun) in boxes(traf).into_iter().filter(|(k, _, _)| *k == b"trun") {
                append_run(&mut out, segment, trun, base, default_size, aac);
            }
        }
    }
    let delta = match (audio_at, video_at) {
        (Some(a), Some(v)) => sane_delta(a - v),
        _ => 0.0,
    };
    Some((out, delta))
}

/// Writes one run of AAC frames, each behind the ADTS header a decoder needs.
fn append_run(
    out: &mut Vec<u8>,
    segment: &[u8],
    trun: &[u8],
    base: usize,
    default_size: u32,
    (frequency, channels): (u8, u8),
) -> Option<()> {
    let flags = be32(trun, 0)? & 0x00FF_FFFF;
    let count = be32(trun, 4)?;
    let mut at = 8;
    let mut data = base;
    if flags & 1 != 0 {
        data = base.checked_add_signed(be32(trun, at)? as i32 as isize)?;
        at += 4;
    }
    if flags & 4 != 0 {
        at += 4;
    }
    let field = |bit: u32| if flags & bit != 0 { 4 } else { 0 };
    for _ in 0..count {
        let size = if flags & 0x200 != 0 {
            be32(trun, at + field(0x100))?
        } else {
            default_size
        } as usize;
        at += field(0x100) + field(0x200) + field(0x400) + field(0x800);
        let frame = segment.get(data..data + size)?;
        data += size;
        let len = size + 7;
        if size == 0 || len > 0x1FFF {
            continue;
        }
        out.extend_from_slice(&[
            0xFF,
            0xF1,
            0x40 | frequency << 2 | channels >> 2,
            (channels & 3) << 6 | (len >> 11) as u8,
            (len >> 3) as u8,
            ((len & 7) as u8) << 5 | 0x1F,
            0xFC,
        ]);
        out.extend_from_slice(frame);
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const TS: &[u8] = include_bytes!("../tests/speech/tone.ts");
    const INIT: &[u8] = include_bytes!("../tests/speech/init.mp4");
    const M4S: &[u8] = include_bytes!("../tests/speech/seg0.m4s");

    /// Frames of an ADTS stream; panics when a header does not lead to the next.
    fn adts_frames(audio: &[u8]) -> usize {
        let (mut at, mut frames) = (0, 0);
        while at < audio.len() {
            assert_eq!(audio[at], 0xFF);
            assert_eq!(audio[at + 1] & 0xF6, 0xF0);
            at += usize::from(audio[at + 3] & 3) << 11
                | usize::from(audio[at + 4]) << 3
                | usize::from(audio[at + 5] >> 5);
            frames += 1;
        }
        assert_eq!(at, audio.len());
        frames
    }

    #[test]
    fn reads_the_audio_of_a_ts_segment() {
        let (audio, delta) = extract_audio(None, TS).unwrap();
        // 2 s at 48 kHz is 94 frames of 1024 samples.
        assert!((92..=97).contains(&adts_frames(&audio)));
        assert!((delta - 0.5).abs() < 0.05, "{delta}");
        // The same behind a fake PNG header.
        let mut hidden = b"\x89PNG\r\n\x1a\n and some filler".to_vec();
        hidden.extend_from_slice(TS);
        assert_eq!(extract_audio(None, &hidden).unwrap().0, audio);
    }

    #[test]
    fn reads_the_audio_of_an_fmp4_segment() {
        let (audio, delta) = extract_audio(Some(INIT), M4S).unwrap();
        assert!((90..=97).contains(&adts_frames(&audio)));
        assert!(delta.abs() < 0.1, "{delta}");
    }

    #[test]
    fn damaged_segments_do_not_panic() {
        for cut in (0..TS.len()).step_by(997) {
            let _ = extract_audio(None, &TS[..cut]);
            let _ = extract_audio(None, &TS[cut..]);
        }
        for cut in (0..M4S.len()).step_by(211) {
            let _ = extract_audio(Some(INIT), &M4S[..cut]);
        }
        for cut in 0..INIT.len() {
            let _ = extract_audio(Some(&INIT[..cut]), M4S);
        }
        assert!(extract_audio(None, &[]).is_none());
    }

    #[test]
    fn playlist_gives_start_times_and_keys() {
        let base = Url::parse("https://cdn.example/v/720.m3u8").unwrap();
        let mut tap = SpeechTap::default();
        tap.remember(
            "https://cdn.example/master.m3u8",
            "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv/720.m3u8\n",
            &Url::parse("https://cdn.example/master.m3u8").unwrap(),
        );
        tap.remember(
            "https://cdn.example/v/720.m3u8",
            "#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:7\n#EXTINF:6.5,\na.ts\n\
             #EXT-X-KEY:METHOD=AES-128,URI=\"k.bin\"\n#EXTINF:4,\nb.ts\n#EXTINF:4,\nc.ts\n",
            &base,
        );
        assert!(tap.claim("https://cdn.example/v/a.ts").is_none());
        tap.want("https://cdn.example/master.m3u8", false);
        let a = tap.claim("https://cdn.example/v/a.ts").unwrap();
        assert_eq!((a.start, a.encryption), (0.0, None));
        assert!(tap.claim("https://cdn.example/v/a.ts").is_none());
        // The same film opened again hears its segments again.
        tap.want("https://cdn.example/master.m3u8", true);
        assert!(tap.claim("https://cdn.example/v/a.ts").is_some());
        let c = tap.claim("https://cdn.example/v/c.ts").unwrap();
        assert_eq!(c.start, 10.5);
        let enc = c.encryption.unwrap();
        assert_eq!(enc.key_url, "https://cdn.example/v/k.bin");
        assert_eq!(enc.iv, 9u128.to_be_bytes());
        // Another film: what belongs to the old one is dropped.
        tap.push("https://cdn.example/master.m3u8", 0.0, vec![1]);
        tap.want("https://cdn.example/other.m3u8", false);
        assert!(tap.next().is_none());
        assert!(tap.claim("https://cdn.example/v/b.ts").is_none());
    }

    #[test]
    fn decrypts_a_segment() {
        use aes::cipher::BlockEncryptMut;
        let (key, iv) = ([3u8; 16], [9u8; 16]);
        let sealed = cbc::Encryptor::<aes::Aes128>::new(&key.into(), &iv.into())
            .encrypt_padded_vec_mut::<Pkcs7>(TS);
        assert_eq!(decrypt(&sealed, &key, &iv).unwrap(), TS);
        assert!(decrypt(&sealed[..100], &key, &iv).is_none());
    }
}

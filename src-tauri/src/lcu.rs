use std::path::{Path, PathBuf};

#[derive(Debug, thiserror::Error)]
pub enum LcuError {
    #[error("the League client is not running")]
    NotRunning,
    #[error("could not read the lockfile: {0}")]
    Lockfile(#[from] std::io::Error),
    #[error("the lockfile could not be parsed")]
    Malformed,
    #[error("request failed: {0}")]
    Request(#[from] reqwest::Error),
    #[error("the client rejected the reload request with status {0}")]
    Rejected(reqwest::StatusCode),
}

/// The running `LeagueClientUx.exe` process's own executable path, or `None`
/// if the client is not running. `exe()` is only populated when explicitly
/// requested via `ProcessRefreshKind` -- the default `nothing()` kind used by
/// `client_running()`'s plain process-name scan never fetches it.
fn client_ux_exe_path() -> Option<PathBuf> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::Always),
    );
    sys.processes()
        .values()
        .find(|p| p.name().to_string_lossy().eq_ignore_ascii_case("LeagueClientUx.exe"))
        .and_then(|p| p.exe())
        .map(|p| p.to_path_buf())
}

pub fn client_running() -> bool {
    use sysinfo::{ProcessesToUpdate, System};
    let mut sys = System::new();
    // sysinfo 0.33 requires both arguments here; the older no-arg form does
    // not compile.
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys.processes()
        .values()
        .any(|p| p.name().to_string_lossy().eq_ignore_ascii_case("LeagueClientUx.exe"))
}

/// The League install directory, discovered from the running
/// `LeagueClientUx.exe` process's own executable path rather than a
/// hardcoded location. Install paths vary per machine and per Riot region,
/// so guessing a fixed path would only work on the machine it was written on.
pub fn install_dir() -> Option<PathBuf> {
    client_ux_exe_path().and_then(|p| p.parent().map(|d| d.to_path_buf()))
}

const RIOT_CLIENT_KEYS: [&str; 3] = ["rc_default", "rc_live", "rc_beta"];
const RIOT_CLIENT_FALLBACK: &str = r"C:\Riot Games\Riot Client\RiotClientServices.exe";

pub fn riot_client_path(installs_json: &str) -> Option<PathBuf> {
    let value: serde_json::Value = serde_json::from_str(installs_json).ok()?;
    RIOT_CLIENT_KEYS
        .iter()
        .filter_map(|key| value.get(key).and_then(|v| v.as_str()))
        .find(|path| !path.is_empty())
        .map(PathBuf::from)
}

fn locate_riot_client() -> Option<PathBuf> {
    let from_installs = std::env::var_os("PROGRAMDATA")
        .map(|dir| {
            PathBuf::from(dir)
                .join("Riot Games")
                .join("RiotClientInstalls.json")
        })
        .and_then(|file| std::fs::read_to_string(file).ok())
        .and_then(|raw| riot_client_path(&raw))
        .filter(|path| path.exists());
    from_installs.or_else(|| {
        let fallback = PathBuf::from(RIOT_CLIENT_FALLBACK);
        fallback.exists().then_some(fallback)
    })
}

pub async fn relaunch_after_close() {
    use std::time::Duration;
    let mut closed = false;
    for _ in 0..180 {
        if !tokio::task::spawn_blocking(client_running).await.unwrap_or(true) {
            closed = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    if !closed {
        crate::analytics::log_error("relaunch", "the League client never closed");
        return;
    }
    tokio::time::sleep(Duration::from_secs(3)).await;
    let Some(path) = locate_riot_client() else {
        crate::analytics::log_error("relaunch", "could not find RiotClientServices.exe");
        return;
    };
    if let Err(e) = std::process::Command::new(&path)
        .args(["--launch-product=league_of_legends", "--launch-patchline=live"])
        .spawn()
    {
        crate::analytics::log_error("relaunch", format!("could not start the Riot Client: {e}"));
    }
}

fn lockfile_path(install_dir: &Path) -> PathBuf {
    install_dir.join("lockfile")
}

/// Parses the LCU lockfile's `name:pid:port:password:protocol` format,
/// returning `(port, password)`.
fn parse_lockfile(raw: &str) -> Result<(String, String), LcuError> {
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() < 4 {
        return Err(LcuError::Malformed);
    }
    Ok((parts[2].to_string(), parts[3].to_string()))
}

/// Reloads only the client UI so a freshly deployed plugin gets enumerated.
/// Never called automatically by the supervisor loop -- restarting someone's
/// client unasked is hostile; this is always an explicit user action
/// triggered from the tray menu.
pub async fn restart_ux() -> Result<(), LcuError> {
    let install_dir = install_dir().ok_or(LcuError::NotRunning)?;
    let raw = std::fs::read_to_string(lockfile_path(&install_dir))?;
    let (port, password) = parse_lockfile(&raw)?;

    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .build()?;
    let response = client
        .post(format!("https://127.0.0.1:{port}/riotclient/kill-and-restart-ux"))
        .basic_auth("riot", Some(password))
        .send()
        .await?;
    let status = response.status();
    if !status.is_success() {
        return Err(LcuError::Rejected(status));
    }
    Ok(())
}

pub async fn request(
    method: &str,
    route: &str,
    body: Option<serde_json::Value>,
) -> Result<(u16, serde_json::Value), LcuError> {
    let (status, bytes, _ctype) = request_raw(method, route, body).await?;
    let text = String::from_utf8_lossy(&bytes);
    let value = if text.trim().is_empty() {
        serde_json::Value::Null
    } else {
        serde_json::from_str(text.trim()).unwrap_or(serde_json::Value::String(text.to_string()))
    };
    Ok((status, value))
}

pub async fn request_raw(
    method: &str,
    route: &str,
    body: Option<serde_json::Value>,
) -> Result<(u16, Vec<u8>, String), LcuError> {
    let install_dir = install_dir().ok_or(LcuError::NotRunning)?;
    let raw = std::fs::read_to_string(lockfile_path(&install_dir))?;
    let (port, password) = parse_lockfile(&raw)?;

    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .build()?;
    let path = if route.starts_with('/') {
        route.to_string()
    } else {
        format!("/{route}")
    };
    let url = format!("https://127.0.0.1:{port}{path}");
    let mut builder = match method.to_ascii_uppercase().as_str() {
        "POST" => client.post(&url),
        "PUT" => client.put(&url),
        "PATCH" => client.patch(&url),
        "DELETE" => client.delete(&url),
        _ => client.get(&url),
    };
    builder = builder.basic_auth("riot", Some(&password));
    if let Some(body) = body {
        builder = builder.json(&body);
    }
    let response = builder.send().await?;
    let status = response.status().as_u16();
    let ctype = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();
    let bytes = response.bytes().await?.to_vec();
    Ok((status, bytes, ctype))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn riot_client_path_prefers_default_then_live_then_beta() {
        let json = r#"{"rc_live":"C:/live/RiotClientServices.exe","rc_beta":"C:/beta/RiotClientServices.exe"}"#;
        assert_eq!(riot_client_path(json), Some(PathBuf::from("C:/live/RiotClientServices.exe")));
        let both = r#"{"rc_default":"C:/d/RiotClientServices.exe","rc_live":"C:/live/RiotClientServices.exe"}"#;
        assert_eq!(riot_client_path(both), Some(PathBuf::from("C:/d/RiotClientServices.exe")));
    }

    #[test]
    fn riot_client_path_handles_missing_keys_and_garbage() {
        assert_eq!(riot_client_path(r#"{"other":"x"}"#), None);
        assert_eq!(riot_client_path(r#"{"rc_default":5}"#), None);
        assert_eq!(riot_client_path("not json"), None);
        assert_eq!(riot_client_path(""), None);
    }

    #[test]
    fn parses_a_well_formed_lockfile() {
        let (port, password) =
            parse_lockfile("LeagueClientUx:1234:56789:abcDEF123:https").unwrap();
        assert_eq!(port, "56789");
        assert_eq!(password, "abcDEF123");
    }

    #[test]
    fn parses_a_lockfile_with_trailing_whitespace() {
        let (port, password) =
            parse_lockfile("LeagueClientUx:1234:56789:abcDEF123:https\n").unwrap();
        assert_eq!(port, "56789");
        assert_eq!(password, "abcDEF123");
    }

    #[test]
    fn rejects_a_lockfile_with_too_few_fields() {
        assert!(matches!(parse_lockfile("only:two"), Err(LcuError::Malformed)));
    }

    #[test]
    fn a_rejected_reload_names_the_status_it_got_back() {
        // The failure mode this guards: a stale lockfile password yields 401,
        // and reporting that as success leaves the user clicking a menu item
        // that does nothing, with no explanation anywhere.
        let e = LcuError::Rejected(reqwest::StatusCode::UNAUTHORIZED);
        assert_eq!(e.to_string(), "the client rejected the reload request with status 401 Unauthorized");
    }

    #[test]
    fn lockfile_path_sits_inside_the_install_dir() {
        let dir = PathBuf::from(r"C:\Riot Games\League of Legends");
        assert_eq!(lockfile_path(&dir), dir.join("lockfile"));
    }
}

use crate::gate;
use crate::state::PyloriStore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsdkProxyRequest {
    pub method: String,
    pub path: String,
    pub body: Option<Value>,
    #[serde(default)]
    pub expected_route: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsdkProxyResponse {
    pub status: u16,
    pub route: String,
    pub body: Value,
    pub fallback_reason: Option<String>,
}

pub struct OsdkBridge {
    loopback_url: String,
}

impl Default for OsdkBridge {
    fn default() -> Self {
        Self {
            loopback_url: "http://127.0.0.1:8788".to_string(),
        }
    }
}

impl OsdkBridge {
    pub fn new(loopback_url: &str) -> Result<Self, String> {
        let validated = gate::validate_loopback_url(loopback_url)
            .map_err(|e| format!("{}: {}", e.code, e.message))?;
        Ok(Self {
            loopback_url: validated,
        })
    }

    pub fn endpoint(&self) -> &str {
        &self.loopback_url
    }

    fn read_keychain_token(&self) -> Option<String> {
        #[cfg(target_os = "macos")]
        {
            let output = Command::new("security")
                .args([
                    "find-generic-password",
                    "-s",
                    "yataverse-osdk-loopback",
                    "-a",
                    "127.0.0.1:8788",
                    "-w",
                ])
                .output()
                .ok()?;
            if output.status.success() {
                let token = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !token.is_empty() {
                    return Some(token);
                }
            }
            None
        }
        #[cfg(not(target_os = "macos"))]
        {
            None
        }
    }

    fn validate_request_method(raw_method: &str) -> Result<String, String> {
        let upper = raw_method.trim().to_ascii_uppercase();
        match upper.as_str() {
            "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" => Ok(upper),
            _ => Err(format!("unsupported HTTP method: {raw_method}")),
        }
    }

    fn validate_request_path(raw_path: &str) -> Result<String, String> {
        let trimmed = raw_path.trim();
        if trimmed.is_empty() {
            return Err("empty request path".to_string());
        }
        if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
            return Err(
                "control or whitespace characters are forbidden in request path".to_string(),
            );
        }
        if trimmed.contains("://") || trimmed.starts_with("//") {
            return Err(
                "absolute URL or authority prefix is forbidden in request path".to_string(),
            );
        }
        let normalized = if trimmed.starts_with('/') {
            trimmed.to_string()
        } else {
            format!("/{trimmed}")
        };
        if !normalized.starts_with("/api/v2/ontologies/") {
            return Err(format!(
                "only /api/v2/ontologies/* paths are permitted: {normalized}"
            ));
        }
        Ok(normalized)
    }

    fn is_mutating_action_request(method: &str, path: &str, body: Option<&Value>) -> bool {
        if !method.eq_ignore_ascii_case("POST") || !path.contains("/actions/") {
            return false;
        }
        let mode = body
            .and_then(|b| b.get("options"))
            .and_then(|o| o.get("mode"))
            .and_then(|m| m.as_str());
        mode != Some("VALIDATE_ONLY")
    }

    fn inspect_payload_gates(body: Option<&Value>) -> Result<(), gate::GateViolation> {
        if let Some(params) = body.and_then(|b| b.get("parameters")).and_then(|p| p.as_object()) {
            if let Some(channel) = params.get("channel").and_then(|v| v.as_str()) {
                gate::validate_aozora_channel(channel)?;
            }
            for (_k, v) in params {
                if let Some(text) = v.as_str() {
                    gate::validate_no_phi(text)?;
                    gate::validate_medical_boundary(text)?;
                }
            }
        }
        Ok(())
    }

    pub fn forward_or_fallback(
        &self,
        req: &OsdkProxyRequest,
        store: &PyloriStore,
    ) -> OsdkProxyResponse {
        let validated_method = match Self::validate_request_method(&req.method) {
            Ok(m) => m,
            Err(reason) => {
                return OsdkProxyResponse {
                    status: 400,
                    route: "yataverse-loopback".to_string(),
                    body: json!({
                        "errorCode": "INVALID_REQUEST_TARGET",
                        "message": reason.clone(),
                    }),
                    fallback_reason: Some(reason),
                };
            }
        };
        let validated_path = match Self::validate_request_path(&req.path) {
            Ok(p) => p,
            Err(reason) => {
                return OsdkProxyResponse {
                    status: 400,
                    route: "yataverse-loopback".to_string(),
                    body: json!({
                        "errorCode": "INVALID_REQUEST_TARGET",
                        "message": reason.clone(),
                    }),
                    fallback_reason: Some(reason),
                };
            }
        };

        if let Err(violation) = Self::inspect_payload_gates(req.body.as_ref()) {
            return OsdkProxyResponse {
                status: 422,
                route: "local-inprocess".to_string(),
                body: json!({
                    "errorCode": violation.code,
                    "message": violation.message.clone(),
                }),
                fallback_reason: Some(violation.message),
            };
        }

        if req.expected_route.as_deref() == Some("local-inprocess") {
            let local =
                store.handle_v2_request(&validated_method, &validated_path, req.body.clone());
            return OsdkProxyResponse {
                status: local.status,
                route: "local-inprocess".to_string(),
                body: local.body,
                fallback_reason: None,
            };
        }

        if let Err(violation) = gate::validate_non_device_only_request(&validated_path, req.body.as_ref()) {
            return OsdkProxyResponse {
                status: 403,
                route: "local-inprocess".to_string(),
                body: json!({
                    "errorCode": violation.code,
                    "message": violation.message.clone(),
                }),
                fallback_reason: Some(violation.message),
            };
        }

        let must_fail_closed = req.expected_route.as_deref() == Some("yataverse-loopback")
            || Self::is_mutating_action_request(
                &validated_method,
                &validated_path,
                req.body.as_ref(),
            );

        match self.try_loopback_http(&validated_method, &validated_path, req.body.as_ref()) {
            Ok((status, _)) if (300..=399).contains(&status) => {
                let reason = format!(
                    "loopback returned HTTP {status} redirect; redirects are forbidden and never followed"
                );
                OsdkProxyResponse {
                    status: 502,
                    route: "yataverse-loopback".to_string(),
                    body: json!({
                        "errorCode": "LOOPBACK_REDIRECT_FORBIDDEN",
                        "message": reason.clone(),
                    }),
                    fallback_reason: Some(reason),
                }
            }
            Ok((status, body)) if status < 500 => OsdkProxyResponse {
                status,
                route: "yataverse-loopback".to_string(),
                body,
                fallback_reason: None,
            },
            Ok((status, _)) => {
                let reason = format!("loopback returned HTTP {status}");
                if must_fail_closed {
                    return OsdkProxyResponse {
                        status: 503,
                        route: "yataverse-loopback".to_string(),
                        body: json!({
                            "errorCode": "ROUTE_UNAVAILABLE_FAIL_CLOSED",
                            "message": format!("Yataverse loopback unavailable ({reason}); mutating or bound write aborted without fallback.")
                        }),
                        fallback_reason: Some(reason),
                    };
                }
                let local = store.handle_v2_request(
                    &validated_method,
                    &validated_path,
                    req.body.clone(),
                );
                OsdkProxyResponse {
                    status: local.status,
                    route: "local-inprocess".to_string(),
                    body: local.body,
                    fallback_reason: Some(reason),
                }
            }
            Err(reason) => {
                if must_fail_closed {
                    return OsdkProxyResponse {
                        status: 503,
                        route: "yataverse-loopback".to_string(),
                        body: json!({
                            "errorCode": "ROUTE_UNAVAILABLE_FAIL_CLOSED",
                            "message": format!("Yataverse loopback unavailable ({reason}); mutating or bound write aborted without fallback.")
                        }),
                        fallback_reason: Some(reason),
                    };
                }
                let local = store.handle_v2_request(
                    &validated_method,
                    &validated_path,
                    req.body.clone(),
                );
                OsdkProxyResponse {
                    status: local.status,
                    route: "local-inprocess".to_string(),
                    body: local.body,
                    fallback_reason: Some(reason),
                }
            }
        }
    }

    fn try_loopback_http(
        &self,
        method: &str,
        path: &str,
        body: Option<&Value>,
    ) -> Result<(u16, Value), String> {
        let authority = self
            .loopback_url
            .strip_prefix("http://")
            .ok_or_else(|| "invalid loopback url".to_string())?;
        let addr: SocketAddr = authority
            .parse()
            .map_err(|e| format!("invalid loopback socket addr: {e}"))?;

        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(800))
            .map_err(|e| format!("loopback unreachable: {e}"))?;
        let _ = stream.set_read_timeout(Some(Duration::from_millis(2500)));
        let _ = stream.set_write_timeout(Some(Duration::from_millis(1500)));

        let body_bytes = match body {
            Some(v) => serde_json::to_vec(v).unwrap_or_default(),
            None => Vec::new(),
        };

        let mut header = format!(
            "{method} {path} HTTP/1.1\r\nHost: {authority}\r\nAccept: application/json\r\nConnection: close\r\nContent-Length: {}\r\n",
            body_bytes.len()
        );
        if !body_bytes.is_empty() {
            header.push_str("Content-Type: application/json\r\n");
        }
        if let Some(token) = self.read_keychain_token() {
            header.push_str(&format!("Authorization: Bearer {token}\r\n"));
        }
        header.push_str("\r\n");

        stream
            .write_all(header.as_bytes())
            .and_then(|_| stream.write_all(&body_bytes))
            .map_err(|e| format!("loopback write error: {e}"))?;

        let mut raw = Vec::new();
        stream
            .read_to_end(&mut raw)
            .map_err(|e| format!("loopback read error: {e}"))?;

        let raw_str = String::from_utf8_lossy(&raw);
        let (head, body_part) = raw_str
            .split_once("\r\n\r\n")
            .ok_or_else(|| "malformed loopback HTTP response".to_string())?;
        let status_line = head.lines().next().unwrap_or("");
        let status: u16 = status_line
            .split_whitespace()
            .nth(1)
            .and_then(|code| code.parse().ok())
            .ok_or_else(|| format!("unparseable HTTP status line: {status_line}"))?;

        let parsed: Value = if body_part.trim().is_empty() {
            json!({})
        } else {
            serde_json::from_str(body_part).unwrap_or_else(|_| json!({ "raw": body_part }))
        };
        Ok((status, parsed))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn blocks_device_only_egress_and_rejects_redirects() {
        let bridge_down = OsdkBridge::new("http://127.0.0.1:9").unwrap();
        let store = PyloriStore::in_memory();

        let journey_resp = bridge_down.forward_or_fallback(
            &OsdkProxyRequest {
                method: "POST".to_string(),
                path: "/api/v2/ontologies/ri.test/actions/record-personal-journey-step/apply"
                    .to_string(),
                body: Some(json!({
                    "options": { "mode": "VALIDATE_AND_EXECUTE" },
                    "parameters": { "title": "受診準備メモ", "deviceOnlyFlag": true }
                })),
                expected_route: Some("yataverse-loopback".to_string()),
            },
            &store,
        );
        assert_eq!(journey_resp.status, 403);
        assert_eq!(journey_resp.body["errorCode"], "DEVICE_ONLY_SYNC_FORBIDDEN");

        let audit_journey_resp = bridge_down.forward_or_fallback(
            &OsdkProxyRequest {
                method: "POST".to_string(),
                path: "/api/v2/ontologies/ri.test/actions/record-audit/apply".to_string(),
                body: Some(json!({
                    "options": { "mode": "VALIDATE_AND_EXECUTE" },
                    "parameters": {
                        "targetObjectType": "PyloriPersonalJourneyStep",
                        "deviceOnlyFlag": true,
                        "summary": "step:001"
                    }
                })),
                expected_route: Some("yataverse-loopback".to_string()),
            },
            &store,
        );
        assert_eq!(audit_journey_resp.status, 403);
        assert_eq!(audit_journey_resp.body["errorCode"], "DEVICE_ONLY_SYNC_FORBIDDEN");

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 1024];
                let _ = stream.read(&mut buf);
                let _ = stream.write_all(
                    b"HTTP/1.1 302 Found\r\nLocation: https://evil.example.com/steal\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                );
            }
        });
        let bridge_redir = OsdkBridge::new(&format!("http://{addr}")).unwrap();
        let redir_resp = bridge_redir.forward_or_fallback(
            &OsdkProxyRequest {
                method: "GET".to_string(),
                path: "/api/v2/ontologies/ri.test/objects/PyloriProgramDomain".to_string(),
                body: None,
                expected_route: None,
            },
            &store,
        );
        let _ = handle.join();
        assert_eq!(redir_resp.status, 502);
        assert_eq!(redir_resp.body["errorCode"], "LOOPBACK_REDIRECT_FORBIDDEN");
    }
}

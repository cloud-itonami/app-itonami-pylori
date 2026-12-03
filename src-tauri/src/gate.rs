#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GateViolation {
    pub code: &'static str,
    pub message: String,
}

impl GateViolation {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

/// Strictly requires loopback HTTP URLs (`http://127.0.0.1:<port>` or `http://[::1]:<port>`).
pub fn validate_loopback_url(raw_url: &str) -> Result<String, GateViolation> {
    let trimmed = raw_url.trim();
    if !trimmed.starts_with("http://") {
        return Err(GateViolation::new(
            "NON_LOOPBACK_ENDPOINT",
            "Yataverse OSDK endpoint must use http:// on loopback only.",
        ));
    }
    let after_scheme = trimmed["http://".len()..].trim_end_matches('/');
    if after_scheme.contains('/')
        || after_scheme.contains('?')
        || after_scheme.contains('#')
        || after_scheme.contains('@')
    {
        return Err(GateViolation::new(
            "NON_LOOPBACK_ENDPOINT",
            format!("Loopback endpoint must not contain userinfo, path, query, or fragment: {trimmed}"),
        ));
    }
    let is_ipv4_loopback = if let Some(port_str) = after_scheme.strip_prefix("127.0.0.1:") {
        matches!(port_str.parse::<u16>(), Ok(1..=65535))
    } else {
        after_scheme == "127.0.0.1"
    };
    let is_ipv6_loopback = if let Some(port_str) = after_scheme.strip_prefix("[::1]:") {
        matches!(port_str.parse::<u16>(), Ok(1..=65535))
    } else {
        after_scheme == "[::1]"
    };

    if !is_ipv4_loopback && !is_ipv6_loopback {
        return Err(GateViolation::new(
            "NON_LOOPBACK_ENDPOINT",
            format!("Only 127.0.0.1 or [::1] loopback endpoints are permitted: {trimmed}"),
        ));
    }

    Ok(format!("http://{after_scheme}"))
}

/// Blocks clinical prescribing, diagnosis, dosing, or efficacy-guarantee claims.
pub fn validate_medical_boundary(text: &str) -> Result<(), GateViolation> {
    let lower = text.to_ascii_lowercase();
    let blocked_phrases = [
        "処方します",
        "処方箋を発行",
        "確定診断します",
        "と診断します",
        "必ず治る",
        "完治を保証",
        "絶対効く",
        "受診は不要",
        "we prescribe",
        "i prescribe",
        "diagnose you",
        "guaranteed cure",
    ];
    for phrase in blocked_phrases {
        if text.contains(phrase) || lower.contains(phrase) {
            return Err(GateViolation::new(
                "MEDICAL_BOUNDARY_BLOCKED",
                format!("Medical practice / efficacy-guarantee language '{phrase}' is blocked by yakuwari.edn."),
            ));
        }
    }
    Ok(())
}

/// Rejects PHI (emails, phone-like digit sequences, 12-digit IDs, patient-identifying labels).
pub fn validate_no_phi(text: &str) -> Result<(), GateViolation> {
    for label in ["患者名", "生年月日", "診察券番号", "保険証番号"] {
        if text.contains(label) {
            return Err(GateViolation::new(
                "PHI_DATA_BLOCKED",
                format!("Patient-identifying label '{label}' is forbidden."),
            ));
        }
    }

    for token in text.split_whitespace() {
        if let Some((local, domain)) = token.split_once('@') {
            if !local.is_empty() && domain.contains('.') && !domain.ends_with('.') {
                return Err(GateViolation::new(
                    "PHI_DATA_BLOCKED",
                    "Email addresses (PHI) are forbidden.",
                ));
            }
        }
    }

    let digits_only: String = text.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits_only.len() >= 10 && (digits_only.starts_with('0') || digits_only.len() == 12) {
        return Err(GateViolation::new(
            "PHI_DATA_BLOCKED",
            "Phone number or 12-digit personal identifier (PHI) is forbidden.",
        ));
    }

    Ok(())
}

/// Restricts social outreach drafts strictly to aozora.app.
pub fn validate_aozora_channel(channel: &str) -> Result<(), GateViolation> {
    if channel.trim().eq_ignore_ascii_case("aozora.app") {
        Ok(())
    } else {
        Err(GateViolation::new(
            "AOZORA_CHANNEL_FORBIDDEN",
            format!("Only aozora.app channel is permitted, got '{channel}'."),
        ))
    }
}

/// Blocks device-only journey payloads from traversing the remote Yataverse loopback bridge.
pub fn validate_non_device_only_egress(path: &str) -> Result<(), GateViolation> {
    if path.contains("record-personal-journey-step")
        || path.contains("recordPersonalJourneyStep")
        || path.contains("PyloriPersonalJourneyStep")
    {
        return Err(GateViolation::new(
            "DEVICE_ONLY_SYNC_FORBIDDEN",
            "Personal journey steps are strictly device-only and cannot leave the device over loopback.",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_phi_and_medical_boundary_and_non_aozora_channels() {
        assert_eq!(
            validate_no_phi("連絡先 patient@example.com").unwrap_err().code,
            "PHI_DATA_BLOCKED"
        );
        assert_eq!(
            validate_no_phi("電話 090-1234-5678").unwrap_err().code,
            "PHI_DATA_BLOCKED"
        );
        assert_eq!(
            validate_no_phi("患者名 山田太郎").unwrap_err().code,
            "PHI_DATA_BLOCKED"
        );
        assert!(validate_no_phi("一般的な検査の流れを医師に相談する").is_ok());

        assert_eq!(
            validate_medical_boundary("この薬を処方します").unwrap_err().code,
            "MEDICAL_BOUNDARY_BLOCKED"
        );
        assert_eq!(
            validate_medical_boundary("100% guaranteed cure").unwrap_err().code,
            "MEDICAL_BOUNDARY_BLOCKED"
        );
        assert!(validate_medical_boundary("公的ガイドラインに基づき医師にご相談ください").is_ok());

        assert_eq!(
            validate_aozora_channel("x.com").unwrap_err().code,
            "AOZORA_CHANNEL_FORBIDDEN"
        );
        assert!(validate_aozora_channel("aozora.app").is_ok());

        assert_eq!(
            validate_loopback_url("https://evil.example.com").unwrap_err().code,
            "NON_LOOPBACK_ENDPOINT"
        );
        assert!(validate_loopback_url("http://127.0.0.1:8788").is_ok());
        assert_eq!(
            validate_non_device_only_egress("/api/v2/ontologies/x/actions/record-personal-journey-step/apply")
                .unwrap_err()
                .code,
            "DEVICE_ONLY_SYNC_FORBIDDEN"
        );
    }
}

use serde_json::Value;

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

fn contains_dosage_instruction(text: &str, lower: &str) -> bool {
    // Pattern 1: "1日 <n> 回 ... <m> mg"
    if let Some(day_idx) = text.find("1日") {
        let after_day = &text[day_idx + "1日".len()..];
        let trimmed = after_day.trim_start();
        let digit_len = trimmed.bytes().take_while(|b| b.is_ascii_digit()).count();
        if digit_len > 0 && trimmed[digit_len..].trim_start().starts_with('回') && lower.contains("mg") {
            return true;
        }
    }
    // Pattern 2: "<n>mg bid|tid|daily"
    let compact: String = lower.split_whitespace().collect::<Vec<_>>().join(" ");
    for suffix in ["mg bid", "mg tid", "mg daily", "mg/day"] {
        if let Some(pos) = compact.find(suffix) {
            let prefix = compact[..pos].trim_end();
            if prefix.bytes().rev().next().is_some_and(|b| b.is_ascii_digit()) {
                return true;
            }
        }
    }
    false
}

fn contains_eradication_rate_claim(text: &str) -> bool {
    let mut rest = text;
    while let Some(idx) = rest.find("除菌率") {
        let after = rest[idx + "除菌率".len()..].trim_start();
        let mut saw_digit = false;
        let mut saw_dot = false;
        let mut consumed = 0usize;
        for ch in after.chars() {
            if ch.is_ascii_digit() {
                saw_digit = true;
                consumed += ch.len_utf8();
            } else if ch == '.' && saw_digit && !saw_dot {
                saw_dot = true;
                consumed += ch.len_utf8();
            } else {
                break;
            }
        }
        if saw_digit {
            let tail = after[consumed..].trim_start();
            if tail.starts_with('%') || tail.starts_with('％') {
                return true;
            }
        }
        rest = after;
    }
    false
}

/// Blocks clinical prescribing, diagnosis, dosing, brand promotion, clinic ads, or efficacy-guarantee claims.
pub fn validate_medical_boundary(text: &str) -> Result<(), GateViolation> {
    let lower = text.to_ascii_lowercase();
    let blocked_phrases = [
        "あなたに処方",
        "あなたへ処方",
        "処方します",
        "処方箋を発行",
        "確定診断します",
        "と診断します",
        "診断結果:",
        "診断結果：",
        "必ず治る",
        "100%除菌",
        "100% 除菌",
        "完治を保証",
        "絶対効く",
        "確実に予防できる",
        "絶対に防げる",
        "胃がんを防げる",
        "胃がんを予防できる",
        "除菌で胃がんを防げる",
        "胃がん予防アプリ",
        "受診は不要",
        "病院に行かなくてよい",
        "自己判断で中止",
        "自己判断で服用を中止",
        // Unapproved/direct brand-drug promotion (Pharmaceutical Affairs Act Art. 66/68)
        "タケキャブ",
        "ボノサップ",
        "ボノピオン",
        "ランサップ",
        "ランピオン",
        "ラベキュア",
        "ラベファイン",
        "クラリス錠",
        "クラリシッド",
        "サワシリン",
        "パセトシン",
        "フラジール",
        "タケプロン",
        "ネキシウム",
        "パリエット",
        "アモリン",
        "オメプラール",
        "オメプラゾン",
        // Clinic / hospital promotional expressions (Medical Advertising Guidelines)
        "おすすめのクリニック",
        "おすすめクリニック",
        "おすすめの病院",
        "おすすめの医療機関",
        "評判の良いクリニック",
        "当院で除菌",
        "名医を紹介",
        // English equivalents
        "we prescribe",
        "i prescribe",
        "diagnose you",
        "guaranteed cure",
        "100% eradication",
        "prevents gastric cancer",
        "prevent gastric cancer",
        "recommended clinic",
    ];
    for phrase in blocked_phrases {
        if text.contains(phrase) || lower.contains(phrase) {
            return Err(GateViolation::new(
                "MEDICAL_BOUNDARY_BLOCKED",
                format!("Medical practice / advertising / efficacy-guarantee language '{phrase}' is blocked by yakuwari.edn."),
            ));
        }
    }
    if contains_dosage_instruction(text, &lower) {
        return Err(GateViolation::new(
            "MEDICAL_BOUNDARY_BLOCKED",
            "Individualized dosage instruction is blocked by yakuwari.edn.",
        ));
    }
    if contains_eradication_rate_claim(text) {
        return Err(GateViolation::new(
            "MEDICAL_BOUNDARY_BLOCKED",
            "Eradication rate efficacy percentage claim is blocked by Medical Advertising Guidelines.",
        ));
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

fn value_references_device_only(value: &Value) -> bool {
    match value {
        Value::Object(map) => {
            if map.get("deviceOnlyFlag") == Some(&Value::Bool(true)) {
                return true;
            }
            for key in ["objectType", "targetObjectType", "objectTypeApiName", "objectTypeId"] {
                if map.get(key).and_then(|v| v.as_str()) == Some("PyloriPersonalJourneyStep") {
                    return true;
                }
            }
            if let Some(action) = map.get("actionName").and_then(|v| v.as_str()) {
                if matches!(
                    action,
                    "record-personal-journey-step"
                        | "recordPersonalJourneyStep"
                        | "clear-personal-journey-steps"
                        | "clearPersonalJourneySteps"
                ) {
                    return true;
                }
            }
            map.values().any(value_references_device_only)
        }
        Value::Array(items) => items.iter().any(value_references_device_only),
        Value::String(s) => s == "PyloriPersonalJourneyStep",
        _ => false,
    }
}

/// Blocks device-only objects and journey-derived audits from traversing the remote Yataverse loopback bridge.
pub fn validate_non_device_only_request(
    path: &str,
    body: Option<&Value>,
) -> Result<(), GateViolation> {
    if path.contains("record-personal-journey-step")
        || path.contains("recordPersonalJourneyStep")
        || path.contains("clear-personal-journey-steps")
        || path.contains("clearPersonalJourneySteps")
        || path.contains("PyloriPersonalJourneyStep")
        || body.is_some_and(value_references_device_only)
    {
        return Err(GateViolation::new(
            "DEVICE_ONLY_SYNC_FORBIDDEN",
            "Personal journey steps and journey-derived audits are strictly device-only and cannot leave the device over loopback.",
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
        assert_eq!(
            validate_medical_boundary("タケキャブを1日2回 20mg 服用").unwrap_err().code,
            "MEDICAL_BOUNDARY_BLOCKED"
        );
        assert_eq!(
            validate_medical_boundary("除菌率92%で胃がんを防げるおすすめのクリニック")
                .unwrap_err()
                .code,
            "MEDICAL_BOUNDARY_BLOCKED"
        );
        assert_eq!(
            validate_medical_boundary("自己判断で中止しても病院に行かなくてよい")
                .unwrap_err()
                .code,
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
            validate_non_device_only_request(
                "/api/v2/ontologies/x/actions/record-personal-journey-step/apply",
                None
            )
            .unwrap_err()
            .code,
            "DEVICE_ONLY_SYNC_FORBIDDEN"
        );
        assert_eq!(
            validate_non_device_only_request(
                "/api/v2/ontologies/x/actions/record-audit/apply",
                Some(&serde_json::json!({
                    "parameters": {
                        "targetObjectType": "PyloriPersonalJourneyStep",
                        "deviceOnlyFlag": true
                    }
                }))
            )
            .unwrap_err()
            .code,
            "DEVICE_ONLY_SYNC_FORBIDDEN"
        );
    }
}

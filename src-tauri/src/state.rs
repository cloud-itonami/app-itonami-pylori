use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;

pub struct LocalV2Response {
    pub status: u16,
    pub body: Value,
}

pub struct PyloriStore {
    inner: Mutex<HashMap<String, Vec<Value>>>,
}

impl PyloriStore {
    pub fn in_memory() -> Self {
        let mut collections: HashMap<String, Vec<Value>> = HashMap::new();
        for key in [
            "PyloriProgramDomain",
            "PyloriEvidenceSource",
            "PyloriAwarenessGuide",
            "PyloriAozoraDraft",
            "PyloriDiagnosticMethod",
            "PyloriEradicationRegimen",
            "PyloriPharmacySopAsset",
            "PyloriDistributionPlan",
            "PyloriPersonalJourneyStep",
            "PyloriAuditRecord",
        ] {
            collections.insert(key.to_string(), Vec::new());
        }
        Self {
            inner: Mutex::new(collections),
        }
    }

    pub fn counts_summary(&self) -> HashMap<String, usize> {
        let guard = self.inner.lock().unwrap();
        guard
            .iter()
            .map(|(k, v)| (k.clone(), v.len()))
            .collect()
    }

    pub fn handle_v2_request(
        &self,
        method: &str,
        path: &str,
        _body: Option<Value>,
    ) -> LocalV2Response {
        let trimmed = path.split('?').next().unwrap_or(path);
        let segments: Vec<&str> = trimmed.split('/').filter(|s| !s.is_empty()).collect();

        if method == "GET" && segments.len() >= 6 && segments[4] == "objects" {
            let object_type = segments[5];
            let guard = self.inner.lock().unwrap();
            let items = guard.get(object_type).cloned().unwrap_or_default();
            return LocalV2Response {
                status: 200,
                body: json!({ "data": items }),
            };
        }

        LocalV2Response {
            status: 501,
            body: json!({
                "errorCode": "LOCAL_HOST_STORE_DELEGATED_TO_FRONTEND",
                "message": format!("Frontend LocalFoundryV2Engine handles interactive OSDK v2 request: {method} {trimmed}")
            }),
        }
    }
}

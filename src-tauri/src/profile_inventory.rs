use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PyloriProfileSummary {
    pub profile_name: String,
    pub catalog_exists: bool,
    pub sources_exists: bool,
    pub yakuwari_ascii_only: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PyloriProfileInventory {
    pub profiles_root: String,
    pub checked_at: String,
    pub profiles: Vec<PyloriProfileSummary>,
}

const EXPECTED_PROFILES: [(&str, &str); 6] = [
    ("pylori-program", "program-state.edn"),
    ("pylori-awareness", "awareness-catalog.edn"),
    ("pylori-formulary", "formulary-catalog.edn"),
    ("pylori-pharmacy", "pharmacy-catalog.edn"),
    ("pylori-distribution", "distribution-catalog.edn"),
    ("pylori-testing", "testing-catalog.edn"),
];

pub fn inspect_local_profiles() -> PyloriProfileInventory {
    let repo_profiles = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(|root| root.join("hermes").join("profiles"));
    let root_path = repo_profiles
        .as_deref()
        .unwrap_or_else(|| Path::new("hermes/profiles"));

    let profiles = EXPECTED_PROFILES
        .iter()
        .map(|(name, catalog_name)| {
            let dir = root_path.join(name);
            let catalog_exists = dir
                .join("workspace")
                .join("catalogs")
                .join(catalog_name)
                .is_file();
            let sources_exists = dir.join("workspace").join("sources.edn").is_file();
            let yakuwari_ascii_only = std::fs::read_to_string(dir.join("yakuwari.edn"))
                .map(|content| content.is_ascii())
                .unwrap_or(false);

            PyloriProfileSummary {
                profile_name: (*name).to_string(),
                catalog_exists,
                sources_exists,
                yakuwari_ascii_only,
            }
        })
        .collect();

    PyloriProfileInventory {
        profiles_root: root_path.display().to_string(),
        checked_at: chrono::Utc::now().to_rfc3339(),
        profiles,
    }
}

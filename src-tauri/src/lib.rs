pub mod gate;
pub mod osdk_bridge;
pub mod profile_inventory;
pub mod state;

use osdk_bridge::{OsdkBridge, OsdkProxyRequest, OsdkProxyResponse};
use profile_inventory::PyloriProfileInventory;
use serde::Serialize;
use state::PyloriStore;
use std::collections::HashMap;
use tauri::State;

pub struct PyloriHostState {
    pub bridge: OsdkBridge,
    pub store: PyloriStore,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PyloriHostStatus {
    pub app_id: String,
    pub ontology_rid: String,
    pub loopback_endpoint: String,
    pub phi_policy: String,
    pub object_counts: HashMap<String, usize>,
    pub checked_at: String,
}

#[tauri::command]
fn pylori_osdk_request(
    request: OsdkProxyRequest,
    state: State<'_, PyloriHostState>,
) -> OsdkProxyResponse {
    state.bridge.forward_or_fallback(&request, &state.store)
}

#[tauri::command]
fn pylori_host_status(state: State<'_, PyloriHostState>) -> PyloriHostStatus {
    PyloriHostStatus {
        app_id: "pylori".to_string(),
        ontology_rid: "ri.ontology.yataverse.ontology.pylori".to_string(),
        loopback_endpoint: state.bridge.endpoint().to_string(),
        phi_policy: "device-only-no-egress".to_string(),
        object_counts: state.store.counts_summary(),
        checked_at: chrono::Utc::now().to_rfc3339(),
    }
}

#[tauri::command]
fn pylori_profile_inventory() -> PyloriProfileInventory {
    profile_inventory::inspect_local_profiles()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let host_state = PyloriHostState {
        bridge: OsdkBridge::default(),
        store: PyloriStore::in_memory(),
    };
    tauri::Builder::default()
        .manage(host_state)
        .invoke_handler(tauri::generate_handler![
            pylori_osdk_request,
            pylori_host_status,
            pylori_profile_inventory,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pylori Tauri application");
}

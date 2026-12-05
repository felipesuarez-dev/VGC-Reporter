use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct Item {
    pub id: String,
    pub name: String,
    pub description: String,
}

/// One species a Mega Stone evolves: `Charizardite X` → `Charizard` →
/// `Charizard-Mega-X`. A stone can list several species (Tatsugirinite covers
/// each Tatsugiri form), so it yields one entry per pair.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct MegaStone {
    pub item: String,
    pub species: String,
    pub mega: String,
}

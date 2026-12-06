//! Which labmaus tournaments belong to a regulation.
//!
//! Labmaus labels each tournament with a regulation. When a new set starts,
//! it can take weeks to publish the new label: in the meantime organizers'
//! M-D events arrive as "Custom format" or still as the previous set ("REG
//! M-D" events labelled "Regulation Set M-C" on 2026-12-05). Querying only the
//! new label then returns nothing and labmaus drops out of the meta.
//!
//! While the regulation's own label is missing from the listing, tournaments
//! are taken from the labels they landed in, but only when their name names
//! this regulation and no other. Once labmaus publishes the label, the own
//! label is used alone again and the name check stops applying.

use crate::adapters::labmaus_client::{LabmausDiscoverTeam, LabmausTournament};
use crate::adapters::LabmausClient;
use crate::error::AppError;
use regex::Regex;
use std::collections::BTreeSet;

/// Regulation codes named in a tournament title: `REG M-D`, `M-D`, `Reg MD`,
/// `Champions-MD`, `[MD …]`. Returned as `M-D`.
fn named_codes(name: &str) -> BTreeSet<String> {
    // No lookaround in the regex crate: the boundaries are checked by hand so
    // a shared separator (`M-D/M-C`) does not hide the second code.
    static RE: once_cell::sync::Lazy<Regex> =
        once_cell::sync::Lazy::new(|| Regex::new(r"(?i)m(?:\s*-\s*)?([a-z])").unwrap());
    let bytes = name.as_bytes();
    let boundary = |i: Option<&u8>| i.map_or(true, |b| !b.is_ascii_alphanumeric());
    RE.captures_iter(name)
        .filter_map(|c| {
            let whole = c.get(0)?;
            let before = whole.start().checked_sub(1).map(|i| &bytes[i]);
            (boundary(before) && boundary(bytes.get(whole.end())))
                .then(|| format!("M-{}", c[1].to_ascii_uppercase()))
        })
        .collect()
}

/// The title names `code` and no other Champions regulation.
pub fn names_only(name: &str, code: &str) -> bool {
    let codes = named_codes(name);
    codes.len() == 1 && codes.contains(code)
}

/// How to read labmaus for one regulation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LabmausPlan {
    /// Labels to ask `discover_teams` for.
    pub labels: Vec<String>,
    /// Keep only teams whose tournament names this regulation.
    pub by_name: bool,
}

pub fn plan(listing: &[LabmausTournament], own_label: &str, code: &str) -> LabmausPlan {
    if listing.iter().any(|t| t.regulation.trim() == own_label) {
        return LabmausPlan {
            labels: vec![own_label.to_string()],
            by_name: false,
        };
    }
    let mut labels: BTreeSet<String> = listing
        .iter()
        .filter(|t| names_only(&t.name, code))
        .map(|t| t.regulation.trim().to_string())
        .collect();
    labels.insert(own_label.to_string());
    LabmausPlan {
        labels: labels.into_iter().collect(),
        by_name: true,
    }
}

/// The tournament counts for this regulation under `plan`.
pub fn tournament_belongs(t: &LabmausTournament, plan: &LabmausPlan, code: &str) -> bool {
    if !plan.by_name {
        return plan.labels.iter().any(|l| l == t.regulation.trim());
    }
    names_only(&t.name, code)
}

/// The team counts for this regulation under `plan`.
pub fn team_belongs(team: &LabmausDiscoverTeam, plan: &LabmausPlan, code: &str) -> bool {
    !plan.by_name
        || team
            .tournament_name
            .as_deref()
            .is_some_and(|name| names_only(name, code))
}

/// Discover teams of one window for the regulation, following `plan`.
/// A label that fails is skipped: partial data beats none.
pub async fn discover_teams(
    labmaus: &LabmausClient,
    from: &str,
    to: &str,
    plan: &LabmausPlan,
    code: &str,
) -> Result<Vec<LabmausDiscoverTeam>, AppError> {
    let mut out = Vec::new();
    let mut last_error = None;
    for label in &plan.labels {
        match labmaus.get_discover_teams(from, to, label).await {
            Ok(teams) => out.extend(teams.into_iter().filter(|t| team_belongs(t, plan, code))),
            Err(e) => {
                tracing::warn!(source = "labmaus", %label, error = %e, "label query failed");
                last_error = Some(e);
            }
        }
    }
    match (out.is_empty(), last_error) {
        (true, Some(e)) if plan.labels.len() == 1 => Err(e),
        _ => Ok(out),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(name: &str, regulation: &str) -> LabmausTournament {
        LabmausTournament {
            id: serde_json::Value::Null,
            name: name.into(),
            date: "2026-12-05".into(),
            division: None,
            num_players: None,
            regulation: regulation.into(),
            status: None,
        }
    }

    #[test]
    fn reads_the_ways_organizers_write_the_set() {
        for name in [
            "METAVGC ARENA #6 | REG M-D | $10",
            "Thavorian Trials 15 (M-D)",
            "[MD Shiny Tatsu to 1st] The Grim Challenge #14",
            "Sitrus-Series|Champions-MD|#85",
            "ApexVGC REG MD TOUR-1 (Prize-Shiny Tatsugiri)",
            "Reg M-D CTS Tournament",
        ] {
            assert!(names_only(name, "M-D"), "{name}");
        }
        for name in [
            "Pre-Vegas Reg MC #2",
            "VGC UU Regulation M-C Bi-Weekly #3",
            "Raichu Rivalry",
            "Mega Meta Monday",
            "Switch from M-C to M-D special",
            "Double bracket REG M-D/M-C",
        ] {
            assert!(!names_only(name, "M-D"), "{name}");
        }
    }

    #[test]
    fn uses_the_own_label_alone_once_labmaus_publishes_it() {
        let listing = [
            t("Weekly", "Regulation Set M-D"),
            t("REG M-D", "Custom format"),
        ];
        let plan = plan(&listing, "Regulation Set M-D", "M-D");
        assert_eq!(plan.labels, vec!["Regulation Set M-D".to_string()]);
        assert!(!plan.by_name);
        assert!(tournament_belongs(&listing[0], &plan, "M-D"));
        assert!(!tournament_belongs(&listing[1], &plan, "M-D"));
    }

    #[test]
    fn falls_back_to_the_labels_named_m_d_events_landed_in() {
        let listing = [
            t("METAVGC ARENA #6 | REG M-D", "Regulation Set M-C"),
            t("Pre-Vegas Reg MC #2", "Regulation Set M-C"),
            t("Friday Fight Night M-D", "Custom format"),
            t("Raichu Rivalry", "Custom format"),
        ];
        let plan = plan(&listing, "Regulation Set M-D", "M-D");
        assert!(plan.by_name);
        assert_eq!(
            plan.labels,
            vec![
                "Custom format".to_string(),
                "Regulation Set M-C".to_string(),
                "Regulation Set M-D".to_string()
            ]
        );
        let kept: Vec<&str> = listing
            .iter()
            .filter(|x| tournament_belongs(x, &plan, "M-D"))
            .map(|x| x.name.as_str())
            .collect();
        assert_eq!(
            kept,
            vec!["METAVGC ARENA #6 | REG M-D", "Friday Fight Night M-D"]
        );
    }

    #[test]
    fn teams_follow_their_tournament_name_in_fallback_mode() {
        let listing = [t("Arena REG M-D", "Custom format")];
        let plan = plan(&listing, "Regulation Set M-D", "M-D");
        let team = |name: Option<&str>| LabmausDiscoverTeam {
            country: None,
            division: None,
            placement: None,
            player: "p".into(),
            record: None,
            team: Vec::new(),
            pokemon_names: Vec::new(),
            team_url: "u".into(),
            tournament_id: None,
            tournament_name: name.map(str::to_string),
        };
        assert!(team_belongs(&team(Some("Arena REG M-D")), &plan, "M-D"));
        assert!(!team_belongs(&team(Some("Pre-Vegas Reg MC")), &plan, "M-D"));
        assert!(!team_belongs(&team(None), &plan, "M-D"));
    }
}

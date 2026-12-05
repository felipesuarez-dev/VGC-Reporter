//! Week-over-week usage movement, computed from merged meta snapshots.

use crate::domain::{WeeklyUsageTrend, WeeklyWindow};
use std::collections::BTreeMap;

/// A week with fewer teams than this is shown but not used for the deltas:
/// three teams swinging a species by 30 points is noise, not a trend.
pub const MIN_TEAMS_PER_WEEK: u32 = 8;

/// One week's merged usage: species → usage %.
pub struct WeekUsage {
    pub window: WeeklyWindow,
    pub usage: BTreeMap<String, f32>,
}

/// Rising and falling species across `weeks` (oldest first), `limit` each.
/// A species missing from a reliable week counts as 0% there: it fell out of
/// the merged top, which is itself the movement worth showing.
pub fn weekly_movers(
    weeks: &[WeekUsage],
    limit: usize,
) -> (Vec<WeeklyUsageTrend>, Vec<WeeklyUsageTrend>) {
    let reliable: Vec<usize> = weeks
        .iter()
        .enumerate()
        .filter(|(_, week)| !week.window.insufficient)
        .map(|(index, _)| index)
        .collect();
    if reliable.len() < 2 {
        return (Vec::new(), Vec::new());
    }
    let species: std::collections::BTreeSet<&String> =
        weeks.iter().flat_map(|week| week.usage.keys()).collect();
    let value = |index: usize, name: &str| weeks[index].usage.get(name).copied().unwrap_or(0.0);
    let first = reliable[0];
    let last = reliable[reliable.len() - 1];
    let before_last = reliable[reliable.len() - 2];

    let mut trends: Vec<WeeklyUsageTrend> = species
        .into_iter()
        .map(|name| WeeklyUsageTrend {
            species: name.clone(),
            series: weeks
                .iter()
                .map(|week| {
                    (!week.window.insufficient)
                        .then(|| week.usage.get(name).copied().unwrap_or(0.0))
                })
                .collect(),
            change: value(last, name) - value(first, name),
            momentum: value(last, name) - value(before_last, name),
        })
        .collect();

    trends.sort_by(|a, b| b.change.total_cmp(&a.change));
    let rising = trends
        .iter()
        .filter(|t| t.change > 0.0)
        .take(limit)
        .cloned()
        .collect();
    let falling = trends
        .iter()
        .rev()
        .filter(|t| t.change < 0.0)
        .take(limit)
        .cloned()
        .collect();
    (rising, falling)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn week(teams: u32, usage: &[(&str, f32)]) -> WeekUsage {
        WeekUsage {
            window: WeeklyWindow {
                from: "a".into(),
                to: "b".into(),
                teams,
                insufficient: teams < MIN_TEAMS_PER_WEEK,
            },
            usage: usage.iter().map(|(s, u)| (s.to_string(), *u)).collect(),
        }
    }

    #[test]
    fn ranks_risers_and_fallers_by_change_between_reliable_weeks() {
        let weeks = [
            week(
                40,
                &[("Incineroar", 40.0), ("Garchomp", 10.0), ("Heatran", 0.0)],
            ),
            week(3, &[("Garchomp", 90.0)]),
            week(
                50,
                &[("Incineroar", 30.0), ("Garchomp", 12.0), ("Heatran", 25.0)],
            ),
        ];
        let (rising, falling) = weekly_movers(&weeks, 5);
        assert_eq!(rising[0].species, "Heatran");
        assert_eq!(rising[0].change, 25.0);
        // The thin week is shown as a gap, never used for the delta.
        assert_eq!(rising[0].series, vec![Some(0.0), None, Some(25.0)]);
        assert_eq!(falling[0].species, "Incineroar");
        assert_eq!(falling[0].change, -10.0);
        assert!(!rising.iter().any(|t| t.species == "Incineroar"));
    }

    #[test]
    fn momentum_compares_the_last_two_reliable_weeks() {
        let weeks = [
            week(20, &[("Kingambit", 10.0)]),
            week(20, &[("Kingambit", 30.0)]),
            week(20, &[("Kingambit", 25.0)]),
        ];
        let (rising, _) = weekly_movers(&weeks, 5);
        assert_eq!(rising[0].change, 15.0);
        assert_eq!(rising[0].momentum, -5.0);
    }

    #[test]
    fn needs_two_reliable_weeks() {
        let weeks = [week(20, &[("A", 10.0)]), week(2, &[("A", 50.0)])];
        let (rising, falling) = weekly_movers(&weeks, 5);
        assert!(rising.is_empty() && falling.is_empty());
    }
}

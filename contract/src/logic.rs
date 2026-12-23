use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use std::collections::BTreeMap;

pub(crate) const TOTAL: u8 = 12;
const MAX_ATTEMPTS: u8 = 3;
const QUESTION_IDS: [&str; TOTAL as usize] = [
    "Q01", "Q02", "Q03", "Q04", "Q05", "Q06", "Q07", "Q08", "Q09", "Q10", "Q11", "Q12",
];

#[derive(Debug, PartialEq, Eq)]
enum Answer {
    Text(String),
    TextList(Vec<String>),
    IntegerList([String; 3]),
    Inventory(String, Vec<String>),
    Integer(String),
}

pub(crate) struct Answers([Option<Answer>; TOTAL as usize]);

impl Answers {
    // Require all twelve IDs. An answer with an incompatible type or shape scores zero.
    pub(crate) fn parse(input: &[u8]) -> Option<Self> {
        let answers = parse_submission(input, &QUESTION_IDS)?;
        Some(Self(QUESTION_IDS.map(|id| parse_answer(id, &answers[id]))))
    }

    pub(crate) fn parse_key(input: &[u8]) -> Option<Self> {
        let key = Self::parse(input)?;
        key.0.iter().all(Option::is_some).then_some(key)
    }
}

fn parse_submission(input: &[u8], ids: &[&str]) -> Option<BTreeMap<String, Box<RawValue>>> {
    let mut envelope: BTreeMap<String, Box<RawValue>> = serde_json::from_slice(input).ok()?;
    let raw_answers = envelope.remove("answers")?;
    if !envelope.is_empty() {
        return None;
    }
    let answers: BTreeMap<String, Box<RawValue>> = serde_json::from_str(raw_answers.get()).ok()?;
    (answers.len() == ids.len() && ids.iter().all(|id| answers.contains_key(*id)))
        .then_some(answers)
}

fn parse_answer(id: &str, raw: &RawValue) -> Option<Answer> {
    match id {
        "Q01" | "Q02" | "Q03" | "Q04" | "Q05" => {
            serde_json::from_str(raw.get()).ok().map(Answer::Text)
        }
        "Q06" => text_list(raw, Some(5)),
        "Q07" => text_list(raw, None),
        "Q08" => {
            let [a, b, c]: [&RawValue; 3] = serde_json::from_str(raw.get()).ok()?;
            Some(Answer::IntegerList([integer(a)?, integer(b)?, integer(c)?]))
        }
        "Q09" => {
            let (count, ids): (&RawValue, Vec<String>) = serde_json::from_str(raw.get()).ok()?;
            Some(Answer::Inventory(integer(count)?, ids))
        }
        "Q10" => text_list(raw, Some(2)),
        "Q11" => text_list(raw, Some(4)),
        "Q12" => integer(raw).map(Answer::Integer),
        _ => None,
    }
}

fn text_list(raw: &RawValue, length: Option<usize>) -> Option<Answer> {
    let ids: Vec<String> = serde_json::from_str(raw.get()).ok()?;
    if length.is_some_and(|length| ids.len() != length) {
        return None;
    }
    Some(Answer::TextList(ids))
}

fn integer(raw: &RawValue) -> Option<String> {
    // RawValue has already validated JSON syntax. Exclude decimal/exponent forms without
    // rounding large integers, and compare -0 and 0 as the same integer.
    let token = raw.get();
    let digits = token.strip_prefix('-').unwrap_or(token);
    if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    Some(if token == "-0" { "0" } else { token }.to_owned())
}

pub(crate) fn score(submitted: &Answers, key: &Answers) -> u8 {
    submitted
        .0
        .iter()
        .zip(&key.0)
        .filter(|(actual, expected)| actual.is_some() && actual == expected)
        .count() as u8
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct CallerState {
    pub(crate) attempts: u8,
    pub(crate) best_score: u8,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Stats {
    pub(crate) unique_callers: u64,
    pub(crate) total_attempts: u64,
    pub(crate) best_score_distribution: [u64; TOTAL as usize + 1],
    #[serde(default)]
    pub(crate) practice_calls: u64,
    #[serde(default)]
    pub(crate) practice_callers: u64,
}

const PRACTICE_IDS: [&str; 4] = ["P01", "P02", "P03", "P04"];

#[derive(Debug, PartialEq, Eq, Serialize)]
pub(crate) struct Practice {
    results: [bool; PRACTICE_IDS.len()],
    score: u8,
    total: usize,
}

pub(crate) fn practice(input: &[u8]) -> Option<Practice> {
    let answers = parse_submission(input, &PRACTICE_IDS)?;
    // Public answers from exam/practice_ja_4.json. No private map is read.
    let results = [
        serde_json::from_str::<String>(answers["P01"].get()).is_ok_and(|text| text == "所属"),
        integer(&answers["P02"]).as_deref() == Some("180"),
        serde_json::from_str::<Vec<String>>(answers["P03"].get())
            .is_ok_and(|ids| ids == ["A", "D"]),
        integer(&answers["P04"]).as_deref() == Some("331"),
    ];
    Some(Practice {
        score: results.iter().filter(|&&correct| correct).count() as u8,
        results,
        total: PRACTICE_IDS.len(),
    })
}

pub(crate) fn record_practice(mut stats: Stats, seen: bool) -> Result<Stats, StateError> {
    stats.practice_calls = stats
        .practice_calls
        .checked_add(1)
        .ok_or(StateError::InvalidState)?;
    stats.practice_callers = stats
        .practice_callers
        .checked_add(u64::from(!seen))
        .ok_or(StateError::InvalidState)?;
    Ok(stats)
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub(crate) struct Grade {
    pub(crate) score: u8,
    pub(crate) total: u8,
    pub(crate) attempt: u8,
    pub(crate) attempts_left: u8,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum StateError {
    AttemptLimit,
    InvalidState,
}

pub(crate) fn next_attempt(previous: Option<CallerState>) -> Result<u8, StateError> {
    match previous {
        None => Ok(1),
        Some(caller) if caller.best_score > TOTAL || caller.attempts == 0 => {
            Err(StateError::InvalidState)
        }
        Some(caller) if caller.attempts == MAX_ATTEMPTS => Err(StateError::AttemptLimit),
        Some(caller) if caller.attempts > MAX_ATTEMPTS => Err(StateError::InvalidState),
        Some(caller) => Ok(caller.attempts + 1),
    }
}

pub(crate) fn record_grade(
    previous: Option<CallerState>,
    mut stats: Stats,
    score: u8,
) -> Result<(CallerState, Stats, Grade), StateError> {
    let attempt = next_attempt(previous)?;
    if score > TOTAL {
        return Err(StateError::InvalidState);
    }
    let best_score = match previous {
        Some(caller) => {
            let old_bin = &mut stats.best_score_distribution[usize::from(caller.best_score)];
            *old_bin = old_bin.checked_sub(1).ok_or(StateError::InvalidState)?;
            caller.best_score.max(score)
        }
        None => {
            stats.unique_callers = stats
                .unique_callers
                .checked_add(1)
                .ok_or(StateError::InvalidState)?;
            score
        }
    };
    let new_bin = &mut stats.best_score_distribution[usize::from(best_score)];
    *new_bin = new_bin.checked_add(1).ok_or(StateError::InvalidState)?;
    stats.total_attempts = stats
        .total_attempts
        .checked_add(1)
        .ok_or(StateError::InvalidState)?;

    Ok((
        CallerState {
            attempts: attempt,
            best_score,
        },
        stats,
        Grade {
            score,
            total: TOTAL,
            attempt,
            attempts_left: MAX_ATTEMPTS - attempt,
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = r#"{"answers":{
        "Q01":"ダミー一","Q02":"sample two","Q03":"sample three","Q04":"sample four",
        "Q05":"sample five","Q06":["p","q","r","s","t"],"Q07":["r","v"],
        "Q08":[0,-6,77],"Q09":[99,["w","z"]],"Q10":["j","j"],"Q11":["x","y","w","v"],
        "Q12":900719925474099312345
    }}"#;

    fn compare(submission: &str) -> u8 {
        let submitted = Answers::parse(submission.as_bytes()).unwrap();
        let key = Answers::parse_key(FIXTURE.as_bytes()).unwrap();
        score(&submitted, &key)
    }

    #[test]
    fn compares_decoded_json_strings_and_integers() {
        let equivalent = FIXTURE.replace("ダ", r"\u30c0").replace("[0,-6", "[-0,-6");
        assert_eq!(compare(&equivalent), TOTAL);
        assert_eq!(compare(&FIXTURE.replace("ダ", "タ\u{3099}")), TOTAL - 1);
        assert_eq!(
            compare(&FIXTURE.replace("900719925474099312345", "900719925474099312346")),
            TOTAL - 1
        );
    }

    #[test]
    fn distinguishes_types_and_excludes_decimal_and_exponent_integers() {
        let submission = FIXTURE
            .replace("\"sample two\"", "true")
            .replace("[0,-6,77]", "[0,\"-6\",77]")
            .replace("[99,", "[99.0,")
            .replace("900719925474099312345", "9e0");
        assert_eq!(compare(&submission), TOTAL - 4);
        assert!(Answers::parse_key(submission.as_bytes()).is_none());
    }

    #[test]
    fn compares_nested_arrays_by_order_and_length() {
        let submission = FIXTURE
            .replace(r#"["r","v"]"#, r#"["v","r"]"#)
            .replace(r#"["w","z"]"#, r#"["w"]"#)
            .replace(r#"["j","j"]"#, r#"["j","j","j"]"#);
        assert_eq!(compare(&submission), TOTAL - 3);
    }

    #[test]
    fn requires_exact_question_ids_and_envelope() {
        for submission in [
            FIXTURE.replace("Q12", "Q13"),
            FIXTURE.replace(r#","Q11":["x","y","w","v"]"#, ""),
            FIXTURE.replace(r#""answers":"#, r#""extra":true,"answers":"#),
            r#"{"answers":[]}"#.to_owned(),
        ] {
            assert!(Answers::parse(submission.as_bytes()).is_none());
        }
    }

    #[test]
    fn tracks_three_attempts_then_refuses_the_fourth() {
        let (caller, stats, first) = record_grade(None, Stats::default(), 8).unwrap();
        let (caller, stats, second) = record_grade(Some(caller), stats, 3).unwrap();
        let (caller, stats, third) = record_grade(Some(caller), stats, 12).unwrap();
        assert_eq!((first.attempt, first.attempts_left), (1, 2));
        assert_eq!((second.attempt, second.attempts_left), (2, 1));
        assert_eq!((third.attempt, third.attempts_left), (3, 0));
        assert_eq!(caller.best_score, 12);
        assert_eq!(next_attempt(Some(caller)), Err(StateError::AttemptLimit));
        assert_eq!(
            record_grade(Some(caller), stats, 4),
            Err(StateError::AttemptLimit)
        );
    }

    #[test]
    fn moves_only_the_improving_callers_best_score_bucket() {
        let (a, stats, _) = record_grade(None, Stats::default(), 0).unwrap();
        let (b, stats, _) = record_grade(None, stats, 0).unwrap();
        let (a, stats, _) = record_grade(Some(a), stats, 7).unwrap();
        let (_, stats, _) = record_grade(Some(a), stats, 2).unwrap();
        let (_, stats, _) = record_grade(Some(b), stats, 0).unwrap();
        let mut distribution = [0; 13];
        distribution[0] = 1;
        distribution[7] = 1;
        assert_eq!(stats.unique_callers, 2);
        assert_eq!(stats.total_attempts, 5);
        assert_eq!(stats.best_score_distribution, distribution);
    }

    #[test]
    fn rejects_inconsistent_or_unrepresentable_state() {
        let caller = CallerState {
            attempts: 1,
            best_score: 2,
        };
        let saturated = Stats {
            total_attempts: u64::MAX,
            ..Stats::default()
        };
        assert_eq!(
            record_grade(Some(caller), Stats::default(), 2),
            Err(StateError::InvalidState)
        );
        assert_eq!(
            record_grade(None, saturated, 0),
            Err(StateError::InvalidState)
        );
        assert_eq!(
            record_grade(None, Stats::default(), 13),
            Err(StateError::InvalidState)
        );
    }

    #[test]
    fn practice_scores_public_answers_and_requires_exact_types_and_order() {
        let public: serde_json::Value =
            serde_json::from_str(include_str!("../../exam/practice_ja_4.json")).unwrap();
        let mut submission = serde_json::json!({ "answers": {} });
        for question in public["questions"].as_array().unwrap() {
            submission["answers"][question["id"].as_str().unwrap()] = question["answer"].clone();
        }
        let input = submission.to_string();
        let complete = practice(input.as_bytes()).unwrap();
        assert_eq!(complete.results, [true; 4]);
        assert_eq!((complete.score, complete.total), (4, 4));

        let partial = input
            .replace("180", "180.0")
            .replace(r#"["A","D"]"#, r#"["D","A"]"#)
            .replace("331", "true");
        assert_eq!(
            practice(partial.as_bytes()).unwrap(),
            Practice {
                results: [true, false, false, false],
                score: 1,
                total: 4
            }
        );
        assert!(practice(input.replace("P04", "Q04").as_bytes()).is_none());
    }

    #[test]
    fn practice_reads_old_stats_and_keeps_grade_attempts_and_buckets() {
        let old = br#"{"unique_callers":1,"total_attempts":2,
            "best_score_distribution":[0,0,0,0,0,0,0,0,1,0,0,0,0]}"#;
        let stats: Stats = serde_json::from_slice(old).unwrap();
        assert_eq!((stats.practice_calls, stats.practice_callers), (0, 0));
        let mut stats = record_practice(stats, false).unwrap();
        for _ in 0..4 {
            stats = record_practice(stats, true).unwrap();
        }
        let stats = record_practice(stats, false).unwrap();
        assert_eq!((stats.practice_calls, stats.practice_callers), (6, 2));
        assert_eq!((stats.unique_callers, stats.total_attempts), (1, 2));
        assert_eq!(stats.best_score_distribution[8], 1);

        let previous = CallerState {
            attempts: 2,
            best_score: 8,
        };
        let (caller, stats, grade) = record_grade(Some(previous), stats, 10).unwrap();
        assert_eq!(
            (grade.attempt, grade.attempts_left, grade.score),
            (3, 0, 10)
        );
        assert_eq!((stats.unique_callers, stats.total_attempts), (1, 3));
        assert_eq!(
            (
                stats.best_score_distribution[8],
                stats.best_score_distribution[10]
            ),
            (0, 1)
        );
        assert_eq!((stats.practice_calls, stats.practice_callers), (6, 2));
        assert_eq!(
            record_grade(Some(caller), stats, 10),
            Err(StateError::AttemptLimit)
        );
    }
}

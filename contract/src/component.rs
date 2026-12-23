use crate::logic::{self, Answers, CallerState, StateError, Stats};
use serde::{de::DeserializeOwned, Serialize};

wit_bindgen::generate!({
    world: "ja-exam",
    path: "wit",
    generate_all,
});

use exports::z::ja_exam::contracts::{GenericInput, Guest};
use host::interfaces::kv_store;
use host::tenant::tenant_context;

const ANSWER_MAP: &str = "exam-keys";
const STATE_MAP: &str = "exam-counts";
const ANSWER_KEY: &[u8] = b"v1";
const STATS_KEY: &[u8] = b"stats";

struct Component;

impl Guest for Component {
    fn grade(req: GenericInput) -> Result<Vec<u8>, String> {
        let did = tenant_context::authenticated_did()
            .filter(|did| did.len() == 20)
            .ok_or("AUTHENTICATED_DID_REQUIRED")?;
        let tenant = hex::encode(tenant_context::tenant_did());
        let state_map = format!("z:{tenant}:{STATE_MAP}");
        let caller_key = hex::encode(did);
        let previous = read_state::<CallerState>(&state_map, caller_key.as_bytes())?;
        logic::next_attempt(previous).map_err(state_error)?;

        let submitted = req
            .input
            .as_deref()
            .and_then(Answers::parse)
            .ok_or("INVALID_SUBMISSION")?;
        let answer_map = format!("z:{tenant}:{ANSWER_MAP}");
        let key = kv_store::get(&answer_map, ANSWER_KEY)
            .map_err(|_| "ANSWER_KEY_UNAVAILABLE")?
            .as_deref()
            .and_then(Answers::parse_key)
            .ok_or("ANSWER_KEY_UNAVAILABLE")?;

        let current = read_state::<Stats>(&state_map, STATS_KEY)?.unwrap_or_default();
        let score = logic::score(&submitted, &key);
        let (caller, stats, grade) =
            logic::record_grade(previous, current, score).map_err(state_error)?;
        let (caller_bytes, stats_bytes, reply) =
            (encode(&caller)?, encode(&stats)?, encode(&grade)?);

        // Both puts participate in the invocation transaction. Propagate any failure.
        kv_store::put(&state_map, caller_key.as_bytes(), &caller_bytes)
            .map_err(|_| "STATE_UNAVAILABLE")?;
        kv_store::put(&state_map, STATS_KEY, &stats_bytes).map_err(|_| "STATE_UNAVAILABLE")?;
        Ok(reply)
    }

    fn stats(_req: GenericInput) -> Result<Vec<u8>, String> {
        let tenant = hex::encode(tenant_context::tenant_did());
        let map = format!("z:{tenant}:{STATE_MAP}");
        let stats = read_state::<Stats>(&map, STATS_KEY)?.unwrap_or_default();
        encode(&stats)
    }

    fn practice(req: GenericInput) -> Result<Vec<u8>, String> {
        let did = tenant_context::authenticated_did()
            .filter(|did| did.len() == 20)
            .ok_or("AUTHENTICATED_DID_REQUIRED")?;
        let tenant = hex::encode(tenant_context::tenant_did());
        let map = format!("z:{tenant}:{STATE_MAP}");
        let caller_key = format!("practice:{}", hex::encode(did));
        let result = req
            .input
            .as_deref()
            .and_then(logic::practice)
            .ok_or("INVALID_SUBMISSION")?;

        let seen = kv_store::get(&map, caller_key.as_bytes())
            .map_err(|_| "STATE_UNAVAILABLE")?
            .is_some();
        let stats = read_state::<Stats>(&map, STATS_KEY)?.unwrap_or_default();
        let stats = logic::record_practice(stats, seen).map_err(state_error)?;
        let (stats_bytes, reply) = (encode(&stats)?, encode(&result)?);
        // Both writes participate in the same invocation transaction as grade's writes.
        if !seen {
            kv_store::put(&map, caller_key.as_bytes(), b"1").map_err(|_| "STATE_UNAVAILABLE")?;
        }
        kv_store::put(&map, STATS_KEY, &stats_bytes).map_err(|_| "STATE_UNAVAILABLE")?;
        Ok(reply)
    }
}

fn read_state<T: DeserializeOwned>(map: &str, key: &[u8]) -> Result<Option<T>, String> {
    kv_store::get(map, key)
        .map_err(|_| "STATE_UNAVAILABLE")?
        .map(|bytes| serde_json::from_slice(&bytes).map_err(|_| "STATE_UNAVAILABLE".into()))
        .transpose()
}

fn encode(value: &impl Serialize) -> Result<Vec<u8>, String> {
    serde_json::to_vec(value).map_err(|_| "STATE_UNAVAILABLE".into())
}

fn state_error(error: StateError) -> String {
    match error {
        StateError::AttemptLimit => "T3N_ERROR[attempt_limit]: ATTEMPT_LIMIT",
        StateError::InvalidState => "STATE_UNAVAILABLE",
    }
    .into()
}

export!(Component);

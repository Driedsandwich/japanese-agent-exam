#[cfg(any(target_arch = "wasm32", test))]
mod logic;

#[cfg(target_arch = "wasm32")]
mod component;

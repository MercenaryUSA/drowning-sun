//! Scores and settings as one JSON object in `%APPDATA%\com.mercenaryinteractive.drowningsun\save.json`.
//!
//! MercLauncher hashes, repairs and replaces the install folder, so nothing is written next to the exe.
//! Writes go to a temp file that replaces the save, and the last good save is kept as `save.json.bak`.

use serde_json::{Map, Value};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

pub struct SaveFile {
    dir: PathBuf,
}

impl SaveFile {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    /// Never fails: a missing or damaged save falls back to the backup, then to empty.
    pub fn load(&self) -> Map<String, Value> {
        read(&self.dir.join("save.json"))
            .or_else(|| read(&self.dir.join("save.json.bak")))
            .unwrap_or_default()
    }

    pub fn write(&self, data: &Map<String, Value>) -> io::Result<()> {
        fs::create_dir_all(&self.dir)?;
        let (main, tmp) = (self.dir.join("save.json"), self.dir.join("save.json.tmp"));
        let mut f = fs::File::create(&tmp)?;
        f.write_all(&serde_json::to_vec_pretty(data)?)?;
        f.sync_all()?;
        drop(f);
        if read(&main).is_some() {
            fs::copy(&main, self.dir.join("save.json.bak"))?;
        }
        fs::rename(&tmp, &main)
    }
}

fn read(path: &Path) -> Option<Map<String, Value>> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_recovery() {
        let dir = std::env::temp_dir().join(format!("drowning-sun-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let file = SaveFile::new(dir.clone());
        assert!(file.load().is_empty());
        let with = |n: i32| Map::from_iter([("score".to_string(), Value::from(n))]);
        file.write(&with(1)).unwrap();
        file.write(&with(2)).unwrap();
        assert_eq!(file.load(), with(2));
        fs::write(dir.join("save.json"), "{ damaged").unwrap();
        assert_eq!(file.load(), with(1)); // the backup
        file.write(&with(3)).unwrap(); // a damaged save must not replace the good backup
        assert_eq!(read(&dir.join("save.json.bak")), Some(with(1)));
        fs::remove_dir_all(&dir).unwrap();
    }
}

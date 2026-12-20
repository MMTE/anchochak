//! Input bytes → 16 kHz mono f32.
use std::io::Write;
use std::process::{Command, Stdio};

pub fn decode_bytes(data: &[u8]) -> Result<Vec<f32>, String> {
    match run_ffmpeg(data) {
        Ok(pcm) => return Ok(pcm16le_to_f32(&pcm)),
        Err(e) if !e.starts_with("ffmpeg exited") => {
            // ffmpeg missing from PATH: WAV-only fallback
            if data.len() > 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WAVE" {
                return wav_16k_mono(data);
            }
            return Err(format!("could not run ffmpeg: {e}. ffmpeg is required for compressed audio (apt install ffmpeg / brew install ffmpeg / winget install Gyan.FFmpeg (Windows)); without it only 16 kHz mono PCM16 WAV is supported"));
        }
        Err(e) => return Err(format!("ffmpeg could not decode the input: {e}")),
    }
}

fn run_ffmpeg(data: &[u8]) -> Result<Vec<u8>, String> {
    let mut child = Command::new("ffmpeg")
        .args(["-hide_banner", "-loglevel", "error", "-i", "pipe:0",
               "-f", "s16le", "-ar", "16000", "-ac", "1", "pipe:1"])
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn().map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().unwrap();
    let data = data.to_vec();
    // writer thread: stdin closes on drop, so ffmpeg sees end-of-input and
    // the pipe buffer never deadlocks on large uploads
    std::thread::spawn(move || { let _ = stdin.write_all(&data); });
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("ffmpeg exited with {}: {}", out.status, err));
    }
    Ok(out.stdout)
}

pub fn wav_16k_mono(data: &[u8]) -> Result<Vec<f32>, String> {
    let r = hound::WavReader::new(std::io::Cursor::new(data)).map_err(|e| e.to_string())?;
    let spec = r.spec();
    if spec.sample_rate != 16_000 || spec.channels != 1 || spec.bits_per_sample != 16 {
        return Err(format!("WAV must be 16000 Hz mono 16-bit (got {} Hz, {} ch, {} bit); install ffmpeg for automatic conversion",
            spec.sample_rate, spec.channels, spec.bits_per_sample));
    }
    r.into_samples::<i16>()
        .map(|s| s.map(|v| v as f32 / 32768.0).map_err(|e| e.to_string()))
        .collect::<Result<Vec<f32>, String>>()
}

pub fn pcm16le_to_f32(bytes: &[u8]) -> Vec<f32> {
    bytes.chunks_exact(2).map(|p| i16::from_le_bytes([p[0], p[1]]) as f32 / 32768.0).collect()
}

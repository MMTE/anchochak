use anchoochak_kit::audio::{decode_bytes, pcm16le_to_f32};

#[test]
fn pcm16le_converts() {
    assert_eq!(pcm16le_to_f32(&[0x00, 0x00]), vec![0.0]);
    assert_eq!(pcm16le_to_f32(&[0x00, 0x40]), vec![0.5]); // 16384/32768
    assert_eq!(pcm16le_to_f32(&[0x00, 0xC0]), vec![-0.5]); // -16384 as i16
    assert_eq!(pcm16le_to_f32(&[0xFF]), vec![]); // odd byte dropped
}

#[test]
fn wav_fallback_accepts_16k_mono_rejects_others() {
    // the no-ffmpeg path (wav_16k_mono) tested directly, independent of
    // whether ffmpeg happens to be installed
    let ok = test_wav(16000, 1, &[0i16, 16384, -16384]);
    let pcm = anchoochak_kit::audio::wav_16k_mono(&ok).unwrap();
    assert_eq!(pcm, vec![0.0, 0.5, -0.5]);
    for (rate, ch) in [(8000, 1), (16000, 2)] {
        let msg = anchoochak_kit::audio::wav_16k_mono(&test_wav(rate, ch, &[0i16; 8])).unwrap_err();
        assert!(msg.contains("16000"), "{msg}");
    }
}

#[test]
fn truncated_wav_errors_not_panics() {
    // data chunk cut off mid-sample must error cleanly, not panic (exit 101)
    let full = test_wav(16000, 1, &[0i16, 16384, -16384]);
    let r = anchoochak_kit::audio::wav_16k_mono(&full[..full.len() - 1]);
    assert!(r.is_err());
}

/// Writes a minimal PCM16 WAV into bytes via hound itself.
fn test_wav(rate: u32, ch: u16, samples: &[i16]) -> Vec<u8> {
    let mut buf = Vec::new();
    {
        let mut w = hound::WavWriter::new(std::io::Cursor::new(&mut buf),
            hound::WavSpec { channels: ch, sample_rate: rate, bits_per_sample: 16, sample_format: hound::SampleFormat::Int }).unwrap();
        for s in samples { w.write_sample(*s).unwrap(); }
        w.finalize().unwrap();
    }
    buf
}

#[test]
fn garbage_via_ffmpeg_errors_not_panics() {
    // with ffmpeg installed (CI + this Mac) garbage must error cleanly
    let r = decode_bytes(b"not audio at all");
    assert!(r.is_err());
    let msg = r.unwrap_err();
    assert!(msg.contains("ffmpeg"), "{msg}");
}

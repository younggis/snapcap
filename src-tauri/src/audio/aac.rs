//! AAC 编码输入准备（§7.3）
//!
//! 把 48kHz/stereo/f32 交错采样转换为 16-bit PCM，**实际 AAC 编码由
//! `Mp4Writer` 的 SinkWriter 完成**（输出媒体类型为 AAC）。

use anyhow::{anyhow, Result};

/// 送入 SinkWriter 的音频包（32-bit float PCM 交错）。
#[derive(Clone, Debug)]
pub struct EncodedAudioSample {
    /// 小端 f32 交错字节。
    pub bytes: Vec<u8>,
    pub timestamp_100ns: i64,
    pub duration_100ns: i64,
}

/// SinkWriter 音频输入格式（不同机器的 AAC 编码器接受的类型不同）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AudioInputFormat {
    /// 32-bit float PCM（无需转换）。
    F32,
    /// 16-bit 整型 PCM（兼容性最好）。
    I16,
}

/// SinkWriter 音频流的实际规格（由系统 AAC 编码器能力协商得出）。
#[derive(Clone, Copy, Debug)]
pub struct AudioSpec {
    pub format: AudioInputFormat,
    /// 编码器接受的采样率（本机 AAC 编码器仅支持 44100）。
    pub rate: u32,
    /// 编码器接受的声道数（1 或 2）。
    pub channels: u32,
}

/// AAC 编码器前端（PCM 转换）。
pub struct AacEncoder {
    spec: AudioSpec,
}

impl AacEncoder {
    pub fn new(spec: AudioSpec) -> Result<Self> {
        Ok(Self { spec })
    }

    /// 48kHz/stereo f32 交错 → 目标规格的 PCM 小端字节（AAC 输入），并换算时间戳。
    pub fn encode(
        &mut self,
        samples: &[f32],
        timestamp_qpc: i64,
        origin_qpc: i64,
        frequency: i64,
    ) -> Result<Vec<EncodedAudioSample>> {
        if samples.is_empty() || frequency <= 0 {
            return Ok(Vec::new());
        }
        // 采集统一为 48kHz/stereo：先按需降混为单声道，再重采样到编码器采样率。
        let source = if self.spec.channels == 1 {
            samples
                .chunks_exact(2)
                .map(|f| (f[0] + f[1]) * 0.5)
                .collect::<Vec<f32>>()
        } else {
            samples.to_vec()
        };
        let resampled = crate::audio::loopback::resample(
            &source,
            48_000,
            self.spec.rate,
            self.spec.channels as usize,
        );
        let bytes = match self.spec.format {
            AudioInputFormat::F32 => f32_to_le_bytes(&resampled),
            AudioInputFormat::I16 => f32_to_i16_le_bytes(&resampled),
        };
        let t_100ns = timestamp_qpc
            .saturating_sub(origin_qpc)
            .saturating_mul(10_000_000)
            / frequency;
        let frames = (resampled.len() / self.spec.channels as usize) as i64;
        let duration_100ns = if frames > 0 {
            frames.saturating_mul(10_000_000) / self.spec.rate.max(1) as i64
        } else {
            0
        };
        Ok(vec![EncodedAudioSample {
            bytes,
            timestamp_100ns: t_100ns,
            duration_100ns,
        }])
    }
}

/// f32 小端字节，带 tanh 软限幅（AAC 编码器输入格式）。
pub fn f32_to_le_bytes(samples: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(samples.len() * 4);
    for &s in samples {
        let clamped = s.tanh().clamp(-1.0, 1.0);
        out.extend_from_slice(&clamped.to_le_bytes());
    }
    out
}

/// f32 → 16-bit 整型小端 PCM（带 tanh 软限幅）。
pub fn f32_to_i16_le_bytes(samples: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(samples.len() * 2);
    for &s in samples {
        let clamped = s.tanh().clamp(-1.0, 1.0);
        let v = (clamped * i16::MAX as f32).round() as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pcm_length() {
        let bytes = f32_to_le_bytes(&[0.0, 0.5, -0.5, 1.0]);
        assert_eq!(bytes.len(), 16);
    }

    #[test]
    fn pcm_silence() {
        let bytes = f32_to_le_bytes(&[0.0, 0.0]);
        assert_eq!(bytes, vec![0, 0, 0, 0, 0, 0, 0, 0]);
    }

    #[test]
    fn pcm16_length_and_range() {
        let bytes = f32_to_i16_le_bytes(&[0.0, 1.0, -1.0]);
        assert_eq!(bytes.len(), 6);
        let mid = i16::from_le_bytes([bytes[2], bytes[3]]);
        // tanh(1.0) ≈ 0.762 -> ≈ 24957
        assert!(mid > 24_000);
        let low = i16::from_le_bytes([bytes[4], bytes[5]]);
        assert!(low < -24_000);
    }

    #[test]
    fn encoder_timestamp() {
        let mut enc = AacEncoder::new(AudioSpec {
            format: AudioInputFormat::F32,
            rate: 48_000,
            channels: 2,
        })
        .unwrap();
        let out = enc.encode(&[0.0; 1920], 1_000_000, 0, 10_000_000).unwrap();
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].timestamp_100ns, 1_000_000);
    }
}

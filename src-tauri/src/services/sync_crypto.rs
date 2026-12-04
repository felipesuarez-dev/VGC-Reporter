use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use hkdf::Hkdf;
use rand::{rngs::OsRng, RngCore};
use sha2::Sha256;

use crate::domain::sync::{SYNC_MAX_PAYLOAD_BYTES, SYNC_TICKET_VERSION};
use crate::error::AppError;

/// Magic prefix of every v3 wire body. Unauthenticated by itself, but it is
/// part of the AEAD associated data, so a rewritten prefix fails to decrypt.
const MAGIC: &[u8; 4] = b"VGC3";
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const TAG_LEN: usize = 16;
const HEADER_LEN: usize = 4 + SALT_LEN + NONCE_LEN;
const HKDF_INFO: &[u8] = b"VGC-Reporter sync v3 aes-256-gcm";

/// Bytes on the wire for a given plaintext size.
pub fn wire_len(plaintext_len: usize) -> usize {
    HEADER_LEN + plaintext_len + TAG_LEN
}

/// Hard cap for the receiver: a peer can never make us buffer more than this.
pub fn max_wire_bytes() -> usize {
    SYNC_MAX_PAYLOAD_BYTES + HEADER_LEN + TAG_LEN
}

fn derive_key(token: &str, salt: &[u8; SALT_LEN]) -> [u8; 32] {
    let hkdf = Hkdf::<Sha256>::new(Some(salt), token.as_bytes());
    let mut key = [0u8; 32];
    hkdf.expand(HKDF_INFO, &mut key)
        .expect("32 bytes is a valid HKDF-SHA256 output length");
    key
}

fn cipher(token: &str, salt: &[u8; SALT_LEN]) -> Result<Aes256Gcm, AppError> {
    Aes256Gcm::new_from_slice(&derive_key(token, salt))
        .map_err(|_| AppError::Internal("invalid sync encryption key".into()))
}

fn associated_data() -> Vec<u8> {
    let mut aad = Vec::with_capacity(5);
    aad.extend_from_slice(MAGIC);
    aad.push(SYNC_TICKET_VERSION);
    aad
}

/// Encrypts a serialized bundle with a key derived from the sync token.
///
/// Wire layout: `"VGC3"` + salt (16) + nonce (12) + ciphertext + tag (16).
/// Salt and nonce are random per call, so two sessions never share key stream.
pub fn encrypt_bundle(token: &str, plaintext: &[u8]) -> Result<Vec<u8>, AppError> {
    if plaintext.len() > SYNC_MAX_PAYLOAD_BYTES {
        return Err(AppError::Validation(
            "the sync bundle is larger than the transfer limit".into(),
        ));
    }

    let mut salt = [0u8; SALT_LEN];
    OsRng.fill_bytes(&mut salt);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);

    let cipher = cipher(token, &salt)?;
    let aad = associated_data();
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: plaintext,
                aad: &aad,
            },
        )
        .map_err(|_| AppError::Internal("sync encryption failed".into()))?;

    let mut wire = Vec::with_capacity(wire_len(plaintext.len()));
    wire.extend_from_slice(MAGIC);
    wire.extend_from_slice(&salt);
    wire.extend_from_slice(&nonce_bytes);
    wire.extend_from_slice(&ciphertext);
    Ok(wire)
}

/// Decrypts a v3 wire body. Any header, token or ciphertext change fails.
pub fn decrypt_bundle(token: &str, wire: &[u8]) -> Result<Vec<u8>, AppError> {
    if wire.len() < wire_len(0) || wire.len() > max_wire_bytes() {
        return Err(AppError::Validation(
            "the encrypted sync bundle has an invalid size".into(),
        ));
    }
    if &wire[..4] != MAGIC {
        return Err(AppError::Validation(
            "the sync bundle is not encrypted with v3".into(),
        ));
    }

    let mut salt = [0u8; SALT_LEN];
    salt.copy_from_slice(&wire[4..4 + SALT_LEN]);
    let nonce_bytes = &wire[4 + SALT_LEN..HEADER_LEN];

    let cipher = cipher(token, &salt)?;
    let aad = associated_data();
    cipher
        .decrypt(
            Nonce::from_slice(nonce_bytes),
            Payload {
                msg: &wire[HEADER_LEN..],
                aad: &aad,
            },
        )
        .map_err(|_| {
            AppError::Validation(
                "the sync bundle could not be decrypted: wrong token or tampered data".into(),
            )
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef";

    #[test]
    fn round_trips_a_bundle() {
        let plaintext = b"{\"schema\":1,\"teams\":[]}";
        let wire = encrypt_bundle(TOKEN, plaintext).unwrap();
        assert_eq!(wire.len(), wire_len(plaintext.len()));
        assert_eq!(&wire[..4], b"VGC3");
        assert_eq!(decrypt_bundle(TOKEN, &wire).unwrap(), plaintext);
    }

    #[test]
    fn rejects_a_wrong_token() {
        let wire = encrypt_bundle(TOKEN, b"secret bundle").unwrap();
        let other = "ffffffffffffffffffffffffffffffff";
        assert!(decrypt_bundle(other, &wire).is_err());
    }

    #[test]
    fn rejects_tampering_in_every_section() {
        let wire = encrypt_bundle(TOKEN, b"secret bundle").unwrap();
        for index in [0usize, 5, 4 + SALT_LEN, HEADER_LEN, wire.len() - 1] {
            let mut tampered = wire.clone();
            tampered[index] ^= 0x01;
            assert!(
                decrypt_bundle(TOKEN, &tampered).is_err(),
                "tampering byte {index} must fail"
            );
        }
        assert!(decrypt_bundle(TOKEN, &wire[..wire.len() - 1]).is_err());
    }

    #[test]
    fn uses_a_fresh_salt_and_nonce_per_bundle() {
        let first = encrypt_bundle(TOKEN, b"same plaintext").unwrap();
        let second = encrypt_bundle(TOKEN, b"same plaintext").unwrap();
        assert_ne!(first[4..4 + SALT_LEN], second[4..4 + SALT_LEN]);
        assert_ne!(
            first[4 + SALT_LEN..HEADER_LEN],
            second[4 + SALT_LEN..HEADER_LEN]
        );
        assert_ne!(first[HEADER_LEN..], second[HEADER_LEN..]);
    }

    #[test]
    fn never_leaks_the_plaintext() {
        let plaintext = b"Acrobatics 824.5 percent secret";
        let wire = encrypt_bundle(TOKEN, plaintext).unwrap();
        assert!(!wire
            .windows(plaintext.len())
            .any(|window| window == plaintext));
    }

    #[test]
    fn rejects_oversized_payloads() {
        let big = vec![0u8; SYNC_MAX_PAYLOAD_BYTES + 1];
        assert!(encrypt_bundle(TOKEN, &big).is_err());
        assert!(decrypt_bundle(TOKEN, &vec![0u8; max_wire_bytes() + 1]).is_err());
    }
}

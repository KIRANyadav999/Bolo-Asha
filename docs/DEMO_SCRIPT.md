# 3-minute demo video script

**Setup:** backend running with `SARVAM_API_KEY` set (and optionally an LLM key), phone with Expo Go
on the same Wi-Fi, `EXPO_PUBLIC_API_BASE_URL=http://<LAN-IP>:4000`. Sign in once online.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Welcome screen | "ASHA workers carry India's last-mile health system on paper registers. Bolo ASHA lets them just speak." |
| 0:20–0:40 | Language picker → తెలుగు; dashboard | "22 Indian languages plus English, in their own scripts. Telugu, Hindi and English are complete today." |
| 0:40–1:30 | Home → big mic → speak in Telugu ("Radha, BP 150/100, headache, no fever, 58 kg") → stop → voice visit screen | "One tap. The audio is saved on the phone first; Sarvam Saaras turns it into text, Sarvam-105B fills the form, and the patient is matched from the name she said." |
| 1:30–2:10 | Check & confirm screen | "Values are pre-filled but nothing is trusted blindly — each shows where it came from and needs her ✓. Missing BP is never treated as normal." |
| 2:10–2:35 | Safety check → URGENT referral in Telugu | "A deterministic rules engine — not an AI — flags danger signs and tells her where to refer, reminding her a professional must assess." |
| 2:35–2:55 | Airplane mode → save another visit → dashboard shows "waiting to sync" → turn network on → synced | "Everything works offline and syncs safely when the network returns, without duplicates." |
| 2:55–3:00 | Logo | "Bolo ASHA — speak, record, care." |

Be explicit on screen that patients are fictional and protocols are demonstration-only.

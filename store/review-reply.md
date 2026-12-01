# App Review 답변 (Guideline 2.1 - Information Needed)

App Store Connect → 앱 → 배포 → App Review 정보 → **Notes**에 아래 영문을 붙여 넣고, 화면 녹화 영상은 **Reply to App Review**에 첨부해요.

```
1. Screen recording
Attached to our reply in App Review (recorded on iPhone, latest iOS). It starts from launching the app and shows: taking a photo, verifying it (green "unedited"), editing it in Photos, and verifying again (red, changed area marked). The app has no accounts, no user-generated content shared with others, and no paid features.

2. Purpose and audience
NoFakeCam lets people prove a photo was not edited after it was taken. When a photo is taken in the app, an invisible pattern is embedded in the image. Later, anyone with the app can check whether a copy of that photo is the original or was modified, even after it was sent through messaging apps (which recompress images). It is for everyday users who need trustworthy photos: second-hand sellers and buyers, delivery or damage records, receipts and documents, site and inspection photos, and accident evidence.

3. How to use the main features (no login needed)
1) Open the app and tap the shutter button. Allow camera access. The photo is saved to the photo library with the invisible pattern.
2) Tap "검증하기 / Verify" and pick that photo. The result is green ("unedited").
3) Edit the photo in the Photos app (e.g. draw or crop) and verify it again. The result is red and the changed area is marked.
A bundled sample photo can also be verified by tapping it on the home screen, so no sample files are needed.

4. External services
- Vercel (hosting of our own small API and Vercel Blob storage): stores only an encrypted fingerprint of each photo, keyed by a random ID, so copies sent through messaging apps can be checked. Photos themselves are never uploaded. No personal data, no accounts.
- jsDelivr CDN: loads the Pretendard web font.
No analytics, advertising, authentication, payment, or AI services are used.

5. Regional differences
The app works the same in all regions. Only the interface language changes (Korean or English, based on the device language).

6. Regulated industry / third-party material
Not applicable. The app does not operate in a regulated industry and contains no protected third-party content.
```

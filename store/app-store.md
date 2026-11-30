# App Store Connect 입력 내용

App Store Connect → 앱 → 각 칸에 그대로 붙여 넣으면 돼요. 기본 언어는 **한국어**, 추가 현지화는 **영어(미국)**.

## 앱 정보 (App Information)

| 항목 | 값 |
|---|---|
| 번들 ID | `kr.nofakecam.app` |
| SKU | `nofakecam-ios-1` |
| 기본 카테고리 | 사진 및 비디오 (Photo & Video) |
| 보조 카테고리 | 유틸리티 (Utilities) |
| 연령 등급 | 4+ (설문 전부 "없음") |
| 가격 | 무료 |
| 저작권 | `2026 <이름 또는 상호>` ← 직접 채우기 |
| 개인정보 처리방침 URL | https://watermark-camera-lilac.vercel.app/privacy |
| 지원 URL | https://watermark-camera-lilac.vercel.app/privacy (연락처 이메일이 있는 페이지) |
| 마케팅 URL | https://watermark-camera-lilac.vercel.app |

---

## 한국어 (기본)

**이름** (30자 이내)
```
위조방지 카메라 - NoFakeCam
```

**부제** (30자 이내)
```
수정 안 된 진짜 사진을 증명하세요
```

**프로모션 텍스트** (170자 이내)
```
카톡·메시지로 보낸 사진도 촬영 후 수정됐는지 바로 확인할 수 있어요. 사진은 서버에 올라가지 않습니다.
```

**설명** (4000자 이내)
```
AI로 만든 가짜 사진, 이제 구별할 수 있어요.
이 앱으로 촬영한 사진은 원본인지, 촬영 후 수정됐는지 확인할 수 있어요.

촬영하는 순간 눈에 보이지 않는 고유 패턴이 새겨져, 검증할 때 수정 여부를 알아낼 수 있어요.
촬영한 사진은 메신저로 주고받아도 괜찮아요.
검증이 필요한 순간, 이 앱으로 사진 촬영을 요청하고, 받은 사진은 원본인지 바로 검증해 보세요.

이럴 때 써 보세요
• 영수증·서류·증명서 등 문서 사진의 조작 확인
• 중고거래 실물 인증, 배송·파손 상태 기록
• 현장 사진, 공사·시설 점검 기록
• 사고·피해 증거 사진
• 합성이 아님을 증명해야 하는 모든 사진

사진은 서버로 전송되지 않아요.
수정 여부를 비교하는 데 필요한 작은 암호화 지문만 보관됩니다.
회원가입도 필요 없어요.
```

**키워드** (100자 이내, 쉼표로 구분, 띄어쓰기 없이)
```
사진인증,위조방지,조작확인,합성확인,인증샷,실물인증,워터마크,증거사진,AI사진,진짜사진,중고거래
```

**이 버전의 새로운 기능**
```
첫 출시입니다.
```

---

## English (U.S.)

**Name**
```
NoFakeCam - Proof Camera
```

**Subtitle**
```
Prove your photo wasn't edited
```

**Promotional Text**
```
Even after sending a photo over messaging apps, anyone can check whether it was edited after it was taken. Your photos never leave your device.
```

**Description**
```
AI-made fake photos? Now you can tell.
For photos taken with this app, you can check whether it's the original or was edited after it was taken.

The moment you take a photo, a unique invisible pattern is embedded, so edits can be detected when the photo is verified.
Photos you take can be sent through any messaging app.
When you need proof, ask someone to take the photo with this app, then verify right away that the photo you received is the original.

Great for
• Checking document photos such as receipts, papers and certificates for tampering
• Proving the real item in secondhand deals, recording delivery or damage
• Site photos, construction and facility inspection records
• Evidence photos of accidents or damage
• Any photo you need to prove isn't fake

Your photos are never sent to a server.
Only a small encrypted fingerprint used to check for edits is stored.
No sign-up needed.
```

**Keywords**
```
photo,verify,authentic,proof,tamper,edit,detect,fake,watermark,evidence,real,camera
```

**What's New**
```
First release.
```

---

## 앱 개인정보 보호 (App Privacy) 설문

1. **데이터를 수집합니까?** → 예
2. 수집하는 유형: **사진 또는 비디오 (Photos or Videos)** 하나만 선택
   - 사진 원본은 올라가지 않지만, 사진에서 만든 지문(암호화)을 서버에 보관하므로 보수적으로 신고해요.
3. 사진 또는 비디오 상세:
   - 용도: **앱 기능 (App Functionality)** 만
   - 사용자 신원에 연결됨? → **아니요** (계정 없음, 무작위 사진 ID로만 저장)
   - 추적에 사용? → **아니요**
4. 그 밖의 항목(연락처, 위치, 식별자, 사용 데이터, 진단 등) → 수집 안 함
   - 분석 도구, 광고 SDK, 로그인 없음.

## 수출 규정 (Export Compliance)

- 암호화 사용? → **예**, 그러나 면제 대상: HTTPS와 OS 내장 암호화(Web Crypto의 AES-GCM)만 사용
- Info.plist에 `ITSAppUsesNonExemptEncryption = NO`가 들어 있어 업로드할 때마다 묻지 않아요.

## 심사 메모 (App Review Information → Notes)

```
No login is required.
1) Tap the shutter to take a photo. An invisible pattern is embedded and the photo is saved to the photo library.
2) Tap "검증하기 / Verify" and choose that photo: it shows green ("unedited").
3) Edit the photo (e.g. draw on it in Photos) and verify again: it shows red with the changed area marked.
A bundled sample photo can also be checked by tapping it on the home screen.
Photos are not uploaded; only an encrypted fingerprint (no personal data) is stored to check copies sent through messaging apps.
```

- 연락처: 이름 / 전화번호 / 이메일은 직접 입력 (심사팀만 봐요)
- 데모 계정: 필요 없음 (로그인 없음)

## 스크린샷

`store/screenshots/` 폴더 — 6.9" 아이폰용(1320×2868). App Store Connect에서 6.9" 칸에 올리면 작은 화면은 자동으로 줄여서 써요. iPad는 지원하지 않도록 설정했어요(아이폰 전용).

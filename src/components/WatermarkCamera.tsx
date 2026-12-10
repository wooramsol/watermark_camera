"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { AdMob, BannerAdPluginEvents, BannerAdPosition, BannerAdSize, InterstitialAdPluginEvents } from "@capacitor-community/admob";
import {
  MIN_PIXELS,
  TILE_CELLS,
  embed,
  newPhotoId,
  tileCells,
  verify,
  type Edits,
  type Evidence,
  type VerifyResult,
} from "@/lib/watermark";
import { compare, decodeFingerprint, encodeFingerprint, makeFingerprint } from "@/lib/fingerprint";
import { bundle, fetchFingerprint, flushPending, lookupKey, register } from "@/lib/registry";

const MAX_PIXELS = 16_000_000; // iOS Safari refuses canvases much larger than ~16.7 MP
const FRESH_MS = 10 * 60 * 1000; // a photo straight from the camera has a just-now timestamp

const L = {
  ko: {
    title: "위조방지 카메라",
    lead: "AI로 만든 가짜 사진이 늘고 있어요.\n이 앱으로 촬영한 사진은 눈에 보이지 않는 고유 패턴이 새겨져, 조작된 사진인지 바로 확인할 수 있습니다.",
    sampleBadge: "워터마크 표시",
    sampleTime: "촬영시각: 2026-11-02 12:25:05",
    usesTitle: "이럴 때 이 앱으로 촬영을 요청해 보세요.",
    uses: ["중고거래", "현장사고", "영수증", "인증샷"],
    privacy: "사진은 서버에 저장되지 않고 암호화된 지문만 보관해요.",
    shoot: "촬영하기",
    check: "검증하기",
    working: "워터마크 넣는 중…",
    checking: "확인하는 중…",
    saveIos: "앨범에 저장",
    saveIosHint: "공유 창에서 ‘이미지 저장’을 누르면 사진 앨범에 들어갑니다.",
    savedAndroid: "보이지 않는 워터마크를 추가해 앨범에 저장했어요. (갤러리 › Download)",
    savedApp: "보이지 않는 워터마크를 추가해 사진 앱에 저장했어요.",
    savedToast: "사진 앱에 저장했어요",
    savedToastAndroid: "갤러리에 저장했어요",
    pickNote: "이 앱으로 촬영한 사진만 검증할 수 있습니다.\n검증할 사진을 선택하세요.",
    pickChoose: "사진 선택",
    pickRequest: "촬영 요청하기",
    linkCopied: "설치 링크를 복사했어요",
    linkShared: "설치 링크를 공유했어요",
    pickCancel: "취소",
    saveFail: "앨범에 저장하지 못했어요. 설정 › 위조방지 카메라에서 사진 추가 권한을 허용해 주세요.",
    camFail: "카메라를 열 수 없어요. 설정 › 위조방지 카메라에서 카메라 권한을 허용해 주세요.",
    close: "닫기",
    flip: "전환",
    again: "다시 촬영",
    home: "처음으로",
    notFresh: "카메라로 방금 찍은 사진만 워터마크를 넣을 수 있어요. [촬영하기]로 다시 찍어 주세요.",
    tooSmall: "사진이 너무 작아 워터마크를 넣을 수 없어요.",
    loadFail: "사진을 읽지 못했어요.",
    yes: "이 앱으로 찍은, 수정되지 않은 사진입니다",
    no: "이 앱으로 찍은 사진이 아닙니다",
    noHint: "아주 작게 줄었거나 일부만 남도록 많이 잘린 사진은 확인되지 않을 수 있어요.",
    edited: "편집된 사진입니다",
    editedHint: "이 앱으로 찍은 원본에서 빨갛게 표시된 부분이 바뀌었어요. 픽셀 하나만 바뀌어도 표시돼요.",
    editedArea: "바뀐 영역",
    underOnePct: "1% 미만",
    editedHintCopy: "촬영할 때와 비교해 빨갛게 표시된 부분이 바뀌었어요.",
    unsure: {
      missing: ["촬영 기록을 찾을 수 없어요", "워터마크 패턴은 있지만 등록된 촬영 기록이 없어요. 찍은 휴대폰이 아직 인터넷에 연결되지 않았을 수 있어요. 기록이 확인되기 전에는 이 앱으로 찍은 사진인지 보장할 수 없어요."],
      unverified: ["확인되지 않은 사진이에요", "워터마크 패턴은 있지만 촬영 기록이 정품 앱에서 등록되지 않았어요(웹 또는 이전 버전 포함). 이 앱으로 찍은 사진인지 보장할 수 없어요."],
      offline: ["인터넷 연결이 필요해요", "촬영 기록을 확인하려면 인터넷 연결이 필요해요. 연결된 상태에서 다시 확인해 주세요."],
      noid: ["확인할 수 없어요", "워터마크 패턴은 있지만 너무 작게 줄었거나 많이 잘려 촬영 기록을 읽지 못했어요. 더 큰 사진으로 확인해 주세요."],
      noplace: ["확인할 수 없어요", "워터마크 패턴은 있지만 크게 변형돼 촬영 기록과 맞춰 볼 수 없었어요."],
    },
    registerPending: "인터넷에 연결되면 검증 정보가 자동으로 등록돼요. 그 전에 보낸 사진은 수정 여부를 확인할 수 없어요.",
    at: "촬영 시각",
    timeUnknown: "읽을 수 없음 (사진이 많이 작아짐)",
    state: "상태",
    original: "원본 파일 그대로",
    sentCopy: "전송된 사본 · 촬영 후 수정 없음",
    coverage: "워터마크 패턴 확인 영역",
    layer: "근거 표시",
    legendOk: "워터마크 패턴이 읽힌 곳",
    legendWeak: "워터마크 패턴이 약하거나 없는 곳 — 아주 밝거나 어두운 곳, 또는 편집된 곳",
    expected: "워터마크 패턴",
    read: "이 사진에서 읽은 패턴",
    similarity: "일치도",
    compareHint: "사진 전체에 반복된 워터마크 패턴을 한 칸으로 겹쳐 모은 결과입니다.",
  },
  en: {
    title: "NoFakeCam",
    lead: "AI-made fake photos are on the rise.\nPhotos taken with this app carry an invisible pattern that instantly reveals any tampering.",
    sampleBadge: "Watermark shown",
    sampleTime: "Taken: 2026-11-02 12:25:05",
    usesTitle: "Ask them to shoot with this app for",
    uses: ["Resale", "Accidents", "Receipts", "Proof shots"],
    privacy: "Only an encrypted fingerprint is kept, never your photo.",
    shoot: "Take photo",
    check: "Verify",
    working: "Adding watermark…",
    checking: "Checking…",
    saveIos: "Save to Photos",
    saveIosHint: "Tap “Save Image” in the share sheet to put it in your photo library.",
    savedAndroid: "Added an invisible watermark and saved to your gallery (Gallery › Download).",
    savedApp: "Added a watermark and saved to Photos.",
    savedToast: "Saved to Photos",
    savedToastAndroid: "Saved to Gallery",
    pickNote: "Only photos taken with this app can be verified.\nChoose a photo to verify.",
    pickChoose: "Choose photo",
    pickRequest: "Request a photo",
    linkCopied: "Install link copied",
    linkShared: "Install link shared",
    pickCancel: "Cancel",
    saveFail: "Couldn't save to Photos. Allow adding photos in Settings › NoFakeCam.",
    camFail: "Couldn't open the camera. Allow camera access in Settings › NoFakeCam.",
    close: "Close",
    flip: "Flip",
    again: "Take another",
    home: "Back",
    notFresh: "Only a photo just taken with the camera can be watermarked. Use “Take photo” again.",
    tooSmall: "The photo is too small to carry a watermark.",
    loadFail: "Couldn't read the photo.",
    yes: "Taken with this app — not edited",
    no: "Not taken with this app",
    noHint: "Photos shrunk to a tiny size or cropped down to a small part may not be recognized.",
    edited: "This photo was edited",
    editedHint: "The areas marked in red were changed after this app took the photo — even a single pixel shows up.",
    editedArea: "Changed area",
    underOnePct: "under 1%",
    editedHintCopy: "Compared with the photo as it was taken, the areas marked in red were changed.",
    unsure: {
      missing: ["No capture record found", "It carries the watermark pattern, but no capture record is registered. The phone that took it may not be online yet. Until the record shows up, there's no guarantee it was taken with this app."],
      unverified: ["Not verified", "It carries the watermark pattern, but its capture record wasn't registered by the genuine app (web or older versions included). There's no guarantee it was taken with this app."],
      offline: ["Internet connection needed", "Checking the capture record needs an internet connection. Try again while online."],
      noid: ["Can't be checked", "It carries the watermark pattern, but it was shrunk or cropped too much to read its capture record. Try a larger copy."],
      noplace: ["Can't be checked", "It carries the watermark pattern, but it was changed too much to line up with its capture record."],
    },
    registerPending: "The verification record registers automatically once you're online. Copies sent before that can't be checked for edits.",
    at: "Taken at",
    timeUnknown: "Unreadable (photo shrunk a lot)",
    state: "State",
    original: "Untouched original file",
    sentCopy: "Sent copy · unchanged since it was taken",
    coverage: "Pattern found in",
    layer: "Show evidence",
    legendOk: "Watermark pattern read here",
    legendWeak: "Weak or missing — very bright/dark areas, or edited areas",
    expected: "Watermark pattern",
    read: "Read from this photo",
    similarity: "Match",
    compareHint: "Every repeat of the watermark pattern across the photo, stacked into one tile.",
  },
};

type Locale = keyof typeof L;

/**
 * App Store page; "Request a photo" shares this link so the other person can install the app. Without a country
 * code, link previews (iMessage, KakaoTalk) show the US store's English name, so Korean users share the /kr/ page.
 * The App Store app still opens each person's own store.
 */
const appStoreUrl = (l: Locale) => `https://apps.apple.com/${l === "ko" ? "kr/" : ""}app/id6840840421`;
const SAMPLE_URL = "/sample.jpg"; // our own doorstep photo, watermarked by this app (sent-copy JPEG)
// The sample's photo id; its fingerprint ships with the app (public/sample.fp), so the sample checks offline.
const SAMPLE_ID = "5a3c1e9f0b7d2468";

const noop = () => () => {};
/** Browser language on the client, Korean on the server (so hydration matches the server HTML first). */
const browserLocale = (): Locale => (navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en");

type Shot = { url: string; file: File; saved: boolean; registered: boolean | null };
/** Rectangles in the checked photo's pixels. */
type Rect = { x: number; y: number; w: number; h: number };
/**
 * Comparison with the fingerprint registered at capture by the genuine app (App Attest). The watermark itself is
 * public, so anyone can put it on any image: only a registered, attested record says the photo came from this app.
 * same — content unchanged; edited — changed where shown; unverified — a record not uploaded by the genuine app;
 * the rest: couldn't compare, and why.
 */
type Remote =
  | { kind: "same"; time: Date }
  | { kind: "edited"; time: Date; rects: Rect[]; fraction: number }
  | { kind: "missing" | "unverified" | "offline" | "noid" | "noplace" };
type View =
  | { kind: "home" }
  | { kind: "camera" }
  | { kind: "inking"; url: string } // the photo just taken, while the watermark goes in
  | { kind: "shot"; shot: Shot; from?: string } // from: the "inking" url it replaced, so the photo keeps its place
  | { kind: "check"; res: VerifyResult; remote: Remote | null; url: string; w: number; h: number };

const isAndroid = () => /android/i.test(navigator.userAgent);
/** True inside the iOS/Android app (Capacitor), false on the web. Server render assumes web. */
const isNative = () => Capacitor.isNativePlatform();

/** AdMob "home_banner" unit (the App ID lives in Info.plist). */
const AD_BANNER_ID = "ca-app-pub-8103496536311258/7814623712";
/**
 * The developer's own phones: they get Google test ads, so looking at the app never counts as invalid traffic.
 * The id is the hash the Google Mobile Ads SDK logs on that phone ("To get test ads on this device…"); it can change
 * after the app is deleted and reinstalled.
 */
const AD_TEST_DEVICES = ["9e187d7908e0d58b9f380e0e9d2fdb4a"]; // iPhone 13
let adShown = false; // module-level: survives the home screen unmounting for the privacy page
let adWanted = false; // whether the screen on show wants the banner (home only)
let adInit: Promise<void> | null = null;
const adReady = () =>
  (adInit ??= AdMob.initialize({ testingDevices: AD_TEST_DEVICES, initializeForTesting: true }).then(() => {
    // showBanner returns before the ad loads, and the plugin puts the banner on screen only when it arrives. A hide
    // in between finds nothing to hide, so a photo taken right after launch got the banner over its buttons.
    void AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
      if (!adWanted) AdMob.hideBanner().catch(() => {});
    });
  }));

/** AdMob "result_interstitial" unit, shown sometimes when leaving a verdict. */
const AD_INTERSTITIAL_ID = "ca-app-pub-8103496536311258/3161925234";
const CHECKS = "nofakecam.checks"; // verdicts shown on this install
const AD_DUE = "nofakecam.interstitialDue"; // "1": the next time a verdict is closed, show the interstitial
let adLoaded = false;
let adLoading: Promise<void> | null = null;
let adListening = false;

/** Loads the interstitial ahead of time, so closing a verdict shows it at once. */
function prepareInterstitial() {
  if (!isNative() || adLoaded || localStorage.getItem(AD_DUE) !== "1") return;
  adLoading ??= (async () => {
    await adReady();
    if (!adListening) {
      adListening = true;
      void AdMob.addListener(InterstitialAdPluginEvents.Showed, () => {
        adLoaded = false;
        localStorage.removeItem(AD_DUE);
      });
    }
    await AdMob.prepareInterstitial({ adId: AD_INTERSTITIAL_ID, npa: true });
    adLoaded = true;
  })()
    .catch(() => {})
    .finally(() => (adLoading = null));
}

/**
 * Counts a verdict. The first one is never followed by an ad; after that every third one is (the 4th, 7th, 10th…).
 * The count is kept on the phone, so quitting the app from a verdict carries the ad over to the next verdict closed.
 */
function countCheck() {
  if (!isNative()) return;
  const n = (Number(localStorage.getItem(CHECKS)) || 0) + 1;
  localStorage.setItem(CHECKS, String(n));
  if (n > 1 && (n - 1) % 3 === 0) localStorage.setItem(AD_DUE, "1");
  prepareInterstitial();
}

/** Leaving a verdict: shows the interstitial if one is due and loaded; if it didn't load, it stays due. */
function closeCheck() {
  if (!isNative() || localStorage.getItem(AD_DUE) !== "1") return;
  if (adLoaded) AdMob.showInterstitial().catch(() => (adLoaded = false));
  else prepareInterstitial();
}

/**
 * Home-screen banner (native app only). Shown on home, hidden on every other screen so it never covers the camera
 * or a verdict. Returns the banner height so the home layout can keep its buttons above it.
 */
function useHomeBanner(onHome: boolean) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!isNative()) return;
    const sub = AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => setHeight(s.height));
    prepareInterstitial(); // one left due when the app was quit on a verdict
    return () => void sub.then((h) => h.remove());
  }, []);
  useEffect(() => {
    if (!isNative()) return;
    adWanted = onHome;
    (async () => {
      await adReady();
      if (adWanted !== onHome) return; // the screen changed while initializing; its own run takes over
      if (!onHome) return AdMob.hideBanner();
      if (adShown) return AdMob.resumeBanner();
      adShown = true;
      // Non-personalized ads: no tracking, so no App Tracking Transparency prompt.
      await AdMob.showBanner({
        adId: AD_BANNER_ID,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        npa: true,
      });
    })().catch(() => {});
  }, [onHome]);
  // Leaving for another page (privacy policy) hides it too.
  useEffect(
    () => () => {
      adWanted = false;
      if (isNative() && adShown) AdMob.hideBanner().catch(() => {});
    },
    [],
  );
  return onHome ? height : 0;
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

type PickResult = { cancelled?: boolean; path?: string; name?: string; mimeType?: string };
/** App-only native plugin (ios/App/App/PhotoPickerPlugin.swift): opens the photo library, never the camera. */
const PhotoPicker = registerPlugin<{
  pick(): Promise<PickResult>;
}>("PhotoPicker");

/** iOS app: the share sheet, telling which way the link went (the web's navigator.share can't tell Copy from a share). */
const ShareLink = registerPlugin<{
  share(o: { url: string }): Promise<{ result: "copied" | "shared" | "cancelled" }>;
}>("ShareLink");

/** App: an existing photo to verify, as its original file. null = cancelled. */
async function pickForCheck() {
  const r = await PhotoPicker.pick();
  if (r.cancelled || !r.path) return null;
  const blob = await (await fetch(r.path)).blob();
  return new File([blob], r.name ?? "photo", { type: r.mimeType ?? blob.type });
}

/** App: write the PNG bytes straight into the photo library (add-only permission, no share sheet). */
async function saveToLibrary(shot: Shot) {
  const { Media } = await import("@capacitor-community/media");
  await Media.savePhoto({ path: await blobToDataUrl(shot.file) });
}
const hexBytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const ctx2d = (c: HTMLCanvasElement) =>
  c.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" }) as CanvasRenderingContext2D;

/** Android: a download lands in the Download folder, which the gallery app shows as an album. */
function download(shot: Shot) {
  const a = document.createElement("a");
  a.href = shot.url;
  a.download = shot.file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** iOS: the share sheet's “Save Image” writes straight into Photos. Resolves false if it couldn't open. */
async function shareToPhotos(shot: Shot) {
  if (!navigator.canShare?.({ files: [shot.file] })) return false;
  try {
    await navigator.share({ files: [shot.file] });
    return true;
  } catch {
    return false; // no user activation left after processing, or the user closed the sheet
  }
}

export default function WatermarkCamera() {
  const auto = useSyncExternalStore(noop, browserLocale, (): Locale => "ko");
  const [picked, setPicked] = useState<Locale | null>(null);
  const locale = picked ?? auto;
  const t = L[locale];
  const [view, setView] = useState<View>({ kind: "home" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickNote, setPickNote] = useState(false); // "only this app's photos" note shown before the picker
  const [toast, setToast] = useState<{ text: string; at: number } | null>(null); // a done note in the middle of the screen
  const cameraRef = useRef<HTMLInputElement>(null);
  const adH = useHomeBanner(view.kind === "home");

  const viewUrl = view.kind === "shot" ? view.shot.url : view.kind === "check" || view.kind === "inking" ? view.url : null;
  // Each screen starts at the top (the sample is tapped from further down the home screen).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view.kind, viewUrl]);
  useEffect(
    () => () => {
      if (viewUrl) URL.revokeObjectURL(viewUrl);
    },
    [viewUrl],
  );

  /** Write the watermark into a photo and turn it into a lossless PNG. */
  const watermark = async (src: Blob, when: Date): Promise<Shot> => {
    const bmp = await createImageBitmap(src); // applies EXIF orientation
    const s = Math.min(1, Math.sqrt(MAX_PIXELS / (bmp.width * bmp.height)));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    if (c.width * c.height < MIN_PIXELS) throw new Error(t.tooSmall);
    const g = ctx2d(c);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const img = g.getImageData(0, 0, c.width, c.height);
    const id = newPhotoId();
    embed(img, when, id);
    g.putImageData(img, 0, 0);
    // What the photo looks like now, stored (encrypted) so a messenger copy can later be checked for edits.
    const fp = encodeFingerprint(makeFingerprint(img, when));
    // PNG keeps every pixel exactly, so the pixel layer survives in the album.
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error())), "image/png"));
    const file = new File([blob], `NoFakeCam_${stamp(when)}.png`, { type: "image/png" });
    const shot: Shot = { url: URL.createObjectURL(blob), file, saved: false, registered: null };
    // In the background: saving doesn't wait for the network. Offline → queued and retried later.
    register(id, fp).then((ok) => {
      shot.registered = ok;
      setView((v) => (v.kind === "shot" && v.shot === shot ? { ...v } : v));
    });
    return shot;
  };

  /** Save where this platform can: app → photo library, Android web → download, iOS web → share sheet. */
  const deliver = async (shot: Shot) => {
    if (isNative()) {
      try {
        await saveToLibrary(shot);
        shot.saved = true;
      } catch {
        setError(t.saveFail);
      }
    } else if (isAndroid()) {
      download(shot);
      shot.saved = true;
    } else {
      shot.saved = await shareToPhotos(shot); // usually needs a fresh tap on iOS → falls back to the button
    }
  };

  const process = async (src: Blob, when: Date) => {
    setBusy(t.working);
    // Straight to the result screen with the photo under the pattern; the watermarked file then takes its place.
    const ink = URL.createObjectURL(src);
    setView({ kind: "inking", url: ink });
    await nextFrame();
    try {
      const shot = await watermark(src, when);
      await deliver(shot);
      // Decode first, so swapping the picture doesn't flash.
      const im = new Image();
      im.src = shot.url;
      await im.decode().catch(() => {});
      setView({ kind: "shot", shot, from: ink });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t.loadFail);
      setView({ kind: "home" });
    } finally {
      setBusy(null);
    }
  };

  /** Web: a photo from the phone's camera app (file input with `capture`). */
  const shoot = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    // Browsers that ignore `capture` may offer the gallery; only accept a photo taken just now.
    if (f.lastModified && Date.now() - f.lastModified > FRESH_MS) {
      setError(t.notFresh);
      return;
    }
    await process(f, new Date());
  };

  /** App: our own full-screen camera (no "Use Photo" step); the web uses the phone's camera app. */
  const openCamera = () => {
    setError(null);
    if (isNative()) setView({ kind: "camera" });
    else cameraRef.current?.click();
  };


  const runCheck = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setBusy(t.checking);
    await nextFrame();
    try {
      // No colour conversion / premultiplication: the stored pixel values are needed bit-for-bit.
      const bmp = await createImageBitmap(f, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = ctx2d(c);
      g.drawImage(bmp, 0, 0);
      bmp.close();
      const img = g.getImageData(0, 0, c.width, c.height);
      const res = verify(img);
      const remote = res.found ? await checkRemote(res, img) : null;
      setView({ kind: "check", res, remote, url: URL.createObjectURL(f), w: c.width, h: c.height });
      countCheck();
    } catch {
      setError(t.loadFail);
    } finally {
      setBusy(null);
    }
  };

  /** A copy of an app photo: fetch its fingerprint by the id in the pattern and look for edits. */
  const checkRemote = async (res: VerifyResult, img: ImageData): Promise<Remote> => {
    if (!res.id || !res.evidence) return { kind: "noid" };
    const got = await fetchFingerprint(res.id);
    if (got.kind !== "found") return { kind: got.kind };
    if (!got.attested) return { kind: "unverified" };
    const fp = decodeFingerprint(got.fp);
    if (!fp) return { kind: "missing" };
    await nextFrame();
    const t = compare(fp, img, (res.evidence.tx + res.evidence.ty) / 2);
    if (!t) return { kind: "noplace" };
    const time = new Date(fp.time * 1000);
    return t.rects.length ? { kind: "edited", time, rects: t.rects, fraction: t.fraction } : { kind: "same", time };
  };

  // Uploads that failed (taken offline) go out when the app opens or the connection comes back.
  useEffect(() => {
    flushPending();
    const on = () => flushPending();
    window.addEventListener("online", on);
    lookupKey(hexBytes(SAMPLE_ID)).then((k) => bundle(k, "/sample.fp"));
    return () => window.removeEventListener("online", on);
  }, []);

  const save = async (shot: Shot) => {
    if (isNative()) {
      try {
        await saveToLibrary(shot);
      } catch {
        setError(t.saveFail);
      }
    } else if (isAndroid()) download(shot);
    else if (!(await shareToPhotos(shot))) download(shot); // desktop / browsers without file sharing
  };

  const fmtTime = (d: Date) =>
    d.toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short" });

  const btn = "flex w-full items-center justify-center rounded-2xl px-4 font-bold transition active:scale-[0.98]";
  const primary = `${btn} bg-[#059669] py-4 text-[17px] text-white active:bg-[#047857]`;
  const ghost = `${btn} bg-[#e6f6f0] py-4 text-[17px] text-[#047857]`;

  const cameraInput = (
    <input
      ref={cameraRef}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      onChange={(e) => {
        shoot(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  /** "Request a photo": the system share sheet with the App Store link, so it can go out by any app. */
  const shareInstallLink = async () => {
    setPickNote(false);
    const url = appStoreUrl(locale);
    const done = (text: string) => setToast({ text, at: Date.now() });
    if (Capacitor.getPlatform() === "ios") {
      try {
        const { result } = await ShareLink.share({ url });
        if (result !== "cancelled") done(result === "copied" ? t.linkCopied : t.linkShared);
        return;
      } catch {
        // older build without the plugin: the web way below
      }
    }
    try {
      if (navigator.share) {
        await navigator.share({ url });
        done(t.linkShared);
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // closed the sheet
    }
    try {
      await navigator.clipboard.writeText(url);
      setError(null);
      done(t.linkCopied);
    } catch {
      window.open(appStoreUrl(locale), "_blank");
    }
  };

  /** Opens the note first; the photo picker opens from the note's button. */
  const checkButton = (label: string, cls: string) => (
    <button
      onClick={() => {
        setError(null);
        setPickNote(true);
      }}
      className={`${cls} gap-1.5`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
      {label}
    </button>
  );
  // A <label> around the file input, so on the web the tap itself opens the picker (browsers need a user tap).
  const pickButton = (
    <label
      className={`${primary} cursor-pointer gap-1.5`}
      onClick={(e) => {
        setPickNote(false);
        // The web picker always offers "Take Photo" on iOS; the app opens the photo library straight away.
        if (!isNative()) return;
        e.preventDefault();
        pickForCheck()
          .then((f) => f && runCheck(f))
          .catch(() => setError(t.loadFail));
      }}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="9" cy="10" r="2" />
        <path d="m21 16-5-5-9 9" />
      </svg>
      {t.pickChoose}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          runCheck(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <section
      className={`mx-auto flex max-w-md flex-col px-5 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-4 break-keep ${
        // After a shot and on the verdict: photo + everything on one screen, no scrolling (until the user unfolds
        // the pattern comparison).
        view.kind === "shot" || view.kind === "inking" ? "h-dvh" : "min-h-dvh"
      }`}
      // The banner sits on the safe-area bottom edge, so content stops above banner + home indicator.
      style={adH ? { paddingBottom: `calc(1rem + ${adH}px + env(safe-area-inset-bottom))` } : undefined}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-1">
          {(view.kind === "shot" || view.kind === "check" || view.kind === "inking") && (
            <button
              onClick={() => {
                if (view.kind === "check") closeCheck();
                setView({ kind: "home" });
              }}
              disabled={view.kind === "inking"}
              aria-label={t.home}
              className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-900 active:bg-slate-200"
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
          )}
          <h1 className="truncate text-[24px] font-bold tracking-tight text-[#191f28] min-[375px]:text-[26px]">{t.title}</h1>
        </div>
        <div className="flex shrink-0 rounded-[10px] bg-[#f2f4f6] p-[3px] text-xs font-semibold">
          {(["ko", "en"] as const).map((l) => (
            <button
              key={l}
              onClick={() => setPicked(l)}
              className={`rounded-lg px-2.5 py-1 ${locale === l ? "bg-white text-[#191f28] shadow-sm" : "text-[#8b95a1]"}`}
            >
              {l === "ko" ? "한" : "EN"}
            </button>
          ))}
        </div>
      </div>
      {cameraInput}

      {view.kind === "camera" && (
        <NativeCamera
          labels={{ shutter: t.shoot, close: t.close, flip: t.flip, working: t.working }}
          busy={!!busy}
          onClose={() => setView({ kind: "home" })}
          onFail={() => {
            setError(t.camFail);
            setView({ kind: "home" });
          }}
          onCapture={(blob, when) => process(blob, when)}
        />
      )}

      {view.kind === "home" && (
        <>
          {/* Both languages share one cell so the block keeps its height (and the photo its size) on a language switch. */}
          <div className="mt-3 grid">
            {(["ko", "en"] as const).map((l) => (
              <p
                key={l}
                aria-hidden={l !== locale}
                className={`[grid-area:1/1] whitespace-pre-line text-[15px] leading-relaxed font-normal text-[#4e5968] ${l === locale ? "" : "invisible"}`}
              >
                {L[l].lead}
              </p>
            ))}
          </div>
          {/* One row of tags that stretch to fill the width. The row is one tag high and clips anything that wraps,
              so a tag that doesn't fit is left out whole (never cut off), and the photo below keeps its size. */}
          <p className="mt-5 text-[17px] font-bold text-[#191f28]">{t.usesTitle}</p>
          <ul className="mt-2 flex h-[30px] flex-wrap gap-x-1.5 gap-y-8 overflow-hidden">
            {t.uses.map((u) => (
              <li
                key={u}
                // White with a theme-navy outline, so the tags read as labels, not buttons.
                className="flex h-[30px] flex-auto items-center justify-center rounded-lg bg-[#f2f4f6] px-3 text-[13px] font-semibold whitespace-nowrap text-[#4e5968]"
              >
                {u}
              </li>
            ))}
          </ul>
          {/* Just a picture (not tappable). Grows into the space left above the bottom buttons. */}
          <div className="mt-3 flex min-h-56 w-full flex-1 overflow-hidden rounded-[20px] bg-[#f2f4f6]">
            <SamplePreview badge={t.sampleBadge} time={t.sampleTime} />
          </div>
          {/* Quiet one-liner; tapping it opens the privacy policy. */}
          <Link href="/privacy" className="mt-2.5 flex items-center justify-center gap-1 text-[11px] text-[#8b95a1]">
            <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span className="truncate">{t.privacy}</span>
          </Link>
          {/* Pinned to the bottom so the shutter is on the first screen even on small phones. */}
          <div
            style={adH ? { bottom: `calc(${adH}px + env(safe-area-inset-bottom))` } : undefined}
            className="sticky bottom-0 -mx-5 mt-auto grid grid-cols-2 gap-2 bg-white/95 px-5 pt-3 pb-1 backdrop-blur">
            {checkButton(t.check, `${ghost} ${busy ? "pointer-events-none opacity-40" : ""}`)}
            <button onClick={openCamera} disabled={!!busy} className={`${primary} gap-1.5`}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                <path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              {t.shoot}
            </button>
          </div>
          {/* Fills the home-indicator strip under the native banner so scrolled content doesn't show through. */}
          {adH > 0 && (
            <div aria-hidden className="fixed inset-x-0 bottom-0 z-20 h-[env(safe-area-inset-bottom)] bg-white" />
          )}
        </>
      )}

      {(view.kind === "shot" || view.kind === "inking") && (
        // One layout for both, so going from "adding the watermark" to the result moves nothing; only the picture
        // is swapped and the pattern starts to fade.
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          {/* The photo shrinks to whatever height is left, so the buttons below always fit. */}
          <div className="relative min-h-0 flex-1">
            {/* Keyed by the capture: the same element from "adding" to the result, a fresh one for the next shot
                (on the web, "Take another" starts the next one right from this screen). */}
            <PatternPhoto
              key={view.kind === "inking" ? view.url : (view.from ?? view.shot.url)}
              url={view.kind === "shot" ? view.shot.url : view.url}
              fade={view.kind === "shot"}
            />
            {view.kind === "inking" && (
              <p className="pointer-events-none absolute inset-0 m-auto h-fit w-fit animate-pulse rounded-full bg-slate-900/80 px-4 py-2 text-sm font-bold text-white shadow-lg">
                {t.working}
              </p>
            )}
            {/* Right where "Adding watermark…" was, so the eye is already there. */}
            {view.kind === "shot" && view.shot.saved && (
              <SavedToast key={view.shot.url} text={isAndroid() && !isNative() ? t.savedToastAndroid : t.savedToast} />
            )}
          </div>
          {/* While inking, the same rows are kept (invisible) so nothing shifts when the result arrives. */}
          <div className={view.kind === "inking" ? "invisible" : undefined}>
            {(view.kind === "inking" ? isNative() || isAndroid() : view.shot.saved) ? (
              <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-bold text-emerald-800">
                ✓ {isNative() ? t.savedApp : isAndroid() ? t.savedAndroid : t.saveIosHint}
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-500">{t.saveIosHint}</p>
            )}
            {view.kind === "shot" && view.shot.registered === false && <p className="mt-2 text-xs text-amber-700">{t.registerPending}</p>}
            <div className="shrink-0 pt-3">
              <div className="grid grid-cols-2 gap-2.5">
                {/* Saved already: the next thing to do is verify (e.g. the copy just sent). Not saved yet (iOS web,
                    which needs a tap for the share sheet): saving comes first. */}
                {view.kind === "inking" || view.shot.saved ? (
                  checkButton(t.check, ghost)
                ) : (
                  <button onClick={() => save(view.shot)} className={primary}>
                    {t.saveIos}
                  </button>
                )}
                <button onClick={openCamera} className={view.kind === "inking" || view.shot.saved ? primary : ghost}>
                  {t.again}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {view.kind === "check" && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <Verdict view={view} t={t} fmt={fmtTime} />
        </div>
      )}

      {/* In the middle of the screen, like "Adding watermark…", and floating so nothing shifts while it shows.
          Not on the camera screen or while inking, which show their own message in the middle. */}
      {busy && view.kind !== "camera" && view.kind !== "inking" && (
        <div className="pointer-events-none fixed inset-0 z-20 grid place-items-center">
          <p className="animate-pulse rounded-full bg-slate-900/80 px-4 py-2 text-sm font-bold text-white shadow-lg">{busy}</p>
        </div>
      )}
      {toast && (
        <div className="pointer-events-none fixed inset-0 z-30">
          <SavedToast key={toast.at} text={toast.text} />
        </div>
      )}
      {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}

      {pickNote && (
        <div
          className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/40 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          // The ad banner (native, drawn above the web view) would cover the bottom of the sheet: sit above it.
          style={adH ? { paddingBottom: `calc(${adH}px + env(safe-area-inset-bottom) + 1rem)` } : undefined}
          onClick={() => setPickNote(false)}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="whitespace-pre-line text-center text-[15px] leading-relaxed font-bold text-balance text-[#191f28]">{t.pickNote}</p>
            <div className="mt-5 grid gap-2">
              {pickButton}
              {/* Opens the system share sheet with the install link (copies it where sharing isn't available). */}
              <button onClick={shareInstallLink} className={`${ghost} gap-1.5`}>
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 3v12M7 8l5-5 5 5" />
                  <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
                </svg>
                {t.pickRequest}
              </button>
              <button onClick={() => setPickNote(false)} className={`${btn} bg-[#f2f4f6] py-4 text-[17px] text-[#4e5968]`}>
                {t.pickCancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

type Dict = (typeof L)["ko"];

/** Centered "Saved to Photos" right after the watermark goes in; removes itself when its animation ends. */
function SavedToast({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <p
      role="status"
      onAnimationEnd={(e) => e.target === e.currentTarget && setDone(true)}
      className="saved-toast pointer-events-none absolute inset-0 m-auto flex h-fit w-fit items-center gap-2 rounded-full bg-slate-900/85 py-2.5 pr-5 pl-3 text-base font-bold text-white shadow-lg"
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden>
        <circle cx="12" cy="12" r="11" fill="#10b981" />
        <path className="check" d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="white" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {text}
    </p>
  );
}

function Verdict({
  view,
  t,
  fmt,
}: {
  view: Extract<View, { kind: "check" }>;
  t: Dict;
  fmt: (d: Date) => string;
}) {
  const { res, remote } = view;
  const ev = res.evidence;
  const [layer, setLayer] = useState(true);
  // Only an attested capture record vouches for the photo; the pattern and pixel layer alone can be forged.
  const record = remote?.kind === "same" || remote?.kind === "edited" ? remote : null;
  const edited = !record
    ? null
    : res.edits // the pixel layer pinpoints edits to an original file more finely than the fingerprint
      ? { rects: editsToRects(res.edits), fraction: res.edits.fraction, hint: t.editedHint }
      : record.kind === "edited"
        ? { rects: record.rects, fraction: record.fraction, hint: t.editedHintCopy }
        : null;
  const same = !!record && !edited;
  const time = record?.time ?? null;
  const unsure = !same && !edited && res.found ? t.unsure[remote && remote.kind in t.unsure ? (remote.kind as keyof Dict["unsure"]) : "noid"] : null;
  const showPattern = !edited && ev && res.found;
  const card = "mt-3 shrink-0 rounded-2xl p-4";
  const title = "flex items-center gap-2 text-[17px] leading-snug font-black";
  const badge = "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs text-white";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The photo gets half the screen; the verdict and the pattern comparison follow below (scrolling if needed).
          The box is sized to the photo's own shape (container units), so the overlays (inset-0) line up exactly. */}
      <div className="relative h-[50dvh] shrink-0 [container-type:size]">
        <div
          className="absolute inset-0 m-auto overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
          style={{ width: `min(100cqw, 100cqh * ${view.w / view.h})`, height: `min(100cqh, 100cqw * ${view.h / view.w})` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={view.url} alt="" className="block h-full w-full" />
          {edited ? (
            <EditsOverlay rects={edited.rects} w={view.w} h={view.h} />
          ) : (
            showPattern && layer && <Overlay ev={ev} w={view.w} h={view.h} />
          )}
        </div>
      </div>

      {edited ? (
        <div className={`${card} border-rose-200 bg-rose-50 text-rose-900`}>
          <p className={title}>
            <span className={`${badge} bg-rose-600`}>!</span>
            {t.edited}
          </p>
          <p className="mt-1.5 text-sm leading-snug">{edited.hint}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
            {time && (
              <>
                <dt className="text-rose-700">{t.at}</dt>
                <dd className="font-bold">{fmt(time)}</dd>
              </>
            )}
            <dt className="text-rose-700">{t.editedArea}</dt>
            <dd className="font-bold">{edited.fraction < 0.01 ? t.underOnePct : `${Math.round(edited.fraction * 100)}%`}</dd>
          </dl>
        </div>
      ) : same ? (
        <div className={`${card} border-emerald-200 bg-emerald-50 text-emerald-900`}>
          <p className={title}>
            <span className={`${badge} bg-emerald-600`}>✓</span>
            {t.yes}
          </p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
            <dt className="text-emerald-700">{t.at}</dt>
            <dd className="font-bold">{time ? fmt(time) : t.timeUnknown}</dd>
            <dt className="text-emerald-700">{t.state}</dt>
            <dd className="font-bold">{res.original ? t.original : t.sentCopy}</dd>
          </dl>
        </div>
      ) : unsure ? (
        <div className={`${card} border-amber-200 bg-amber-50 text-amber-900`}>
          <p className={title}>
            <span className={`${badge} bg-amber-500`}>?</span>
            {unsure[0]}
          </p>
          <p className="mt-1.5 text-sm leading-snug">{unsure[1]}</p>
        </div>
      ) : (
        <div className={`${card} bg-[#f9fafb]`}>
          <p className={title}>
            <span className={`${badge} bg-slate-400`}>✕</span>
            {t.no}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{t.noHint}</p>
        </div>
      )}

      {showPattern && (
        <div className="mt-1 flex shrink-0 justify-end">
          <label className="flex items-center gap-1.5 py-2 text-xs font-bold text-slate-600">
            <input type="checkbox" checked={layer} onChange={(e) => setLayer(e.target.checked)} className="accent-emerald-600" />
            {t.layer}
          </label>
        </div>
      )}

      {/* Pattern comparison, always shown. */}
      {ev && (
        <div className={`${showPattern ? "" : "mt-3"} shrink-0 rounded-2xl bg-[#f9fafb] p-4`}>
          {showPattern && (
            <div className="mb-3 space-y-1 text-[11px] leading-snug text-slate-500">
              <p className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-emerald-500/70" />
                {t.legendOk}
              </p>
              <p className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-rose-500/40" />
                {t.legendWeak}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 text-center text-xs font-bold text-slate-600">
            <figure>
              <PatternCanvas cells={ev.expected} />
              <figcaption className="mt-1.5">{t.expected}</figcaption>
            </figure>
            <figure>
              <PatternCanvas cells={ev.read} />
              <figcaption className="mt-1.5">{t.read}</figcaption>
            </figure>
          </div>
          <p className="mt-3 text-center text-sm">
            {t.similarity}{" "}
            <b className={res.found ? "text-emerald-700" : "text-slate-700"}>{Math.round(ev.similarity * 100)}%</b>
          </p>
          <p className="mt-1 text-center text-[11px] text-slate-400">{t.compareHint}</p>
        </div>
      )}
    </div>
  );
}

/** Pixel-layer edit blocks as rectangles. */
function editsToRects(e: Edits): Rect[] {
  const out: Rect[] = [];
  for (let r = 0; r < e.rows; r++)
    for (let c = 0; c < e.cols; c++) if (e.mask[r * e.cols + c]) out.push({ x: c * e.size, y: r * e.size, w: e.size, h: e.size });
  return out;
}

/** The app pattern drawn where it was read: green cells on tiles that matched, a rose wash where it was weak. */
function Overlay({ ev, w, h }: { ev: Evidence; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = Math.min(1, 1400 / Math.max(w, h));
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    const N = TILE_CELLS;
    const cw = (ev.tx / N) * k;
    const ch = (ev.ty / N) * k;
    for (let r = 0; r < ev.rows; r++)
      for (let col = 0; col < ev.cols; col++) {
        const z = ev.z[r * ev.cols + col];
        if (Number.isNaN(z)) continue;
        const X = (ev.gx0 + col * ev.tx) * k;
        const Y = (ev.gy0 + r * ev.ty) * k;
        if (z >= 3) {
          g.fillStyle = `rgba(16,185,129,${Math.min(0.32, 0.14 + z / 80)})`;
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++)
              if (ev.cells[j * N + i] > 0) g.fillRect(X + i * cw, Y + j * ch, cw + 0.3, ch + 0.3);
          g.strokeStyle = "rgba(16,185,129,0.45)";
          g.lineWidth = Math.max(1, c.width / 600);
          g.strokeRect(X, Y, ev.tx * k, ev.ty * k);
        } else {
          g.fillStyle = "rgba(244,63,94,0.16)";
          g.fillRect(X, Y, ev.tx * k, ev.ty * k);
        }
      }
  }, [ev, w, h]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

/** Touching rectangles merged into their bounding boxes: one ring per edited spot. */
function groupRects(rects: Rect[]): Rect[] {
  let boxes = rects.map((r) => ({ ...r }));
  const touch = (a: Rect, b: Rect) =>
    a.x <= b.x + b.w + 1 && b.x <= a.x + a.w + 1 && a.y <= b.y + b.h + 1 && b.y <= a.y + a.h + 1;
  for (let merged = true; merged; ) {
    merged = false;
    const out: Rect[] = [];
    for (const b of boxes) {
      const o = out.find((a) => touch(a, b));
      if (!o) {
        out.push(b);
        continue;
      }
      const x1 = Math.max(o.x + o.w, b.x + b.w);
      const y1 = Math.max(o.y + o.h, b.y + b.h);
      o.x = Math.min(o.x, b.x);
      o.y = Math.min(o.y, b.y);
      o.w = x1 - o.x;
      o.h = y1 - o.y;
      merged = true;
    }
    boxes = out;
  }
  return boxes;
}

/** Red areas where the photo was changed; small edits also get a ring so they can't be missed at preview size. */
function EditsOverlay({ rects, w, h }: { rects: Rect[]; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = Math.min(1, 1400 / Math.max(w, h));
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = "rgba(225,29,72,0.45)";
    for (const r of rects) g.fillRect(r.x * k, r.y * k, r.w * k + 0.5, r.h * k + 0.5);
    g.strokeStyle = "rgba(225,29,72,0.95)";
    g.lineWidth = Math.max(1.5, c.width / 500);
    for (const r of rects) g.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
    const groups = groupRects(rects);
    if (groups.length <= 8) {
      const ring = Math.max(c.width, c.height) * 0.045;
      g.lineWidth = Math.max(3, c.width / 200);
      for (const r of groups) {
        g.beginPath();
        g.arc((r.x + r.w / 2) * k, (r.y + r.h / 2) * k, Math.max(ring, Math.max(r.w, r.h) * k), 0, Math.PI * 2);
        g.stroke();
      }
    }
  }, [rects, w, h]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

function PatternCanvas({ cells }: { cells: Float32Array }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const N = TILE_CELLS;
    c.width = N;
    c.height = N;
    const img = new ImageData(N, N);
    for (let k = 0; k < N * N; k++) {
      const v = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, cells[k])));
      img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = v;
      img.data[k * 4 + 3] = 255;
    }
    c.getContext("2d")!.putImageData(img, 0, 0);
  }, [cells]);
  return <canvas ref={ref} className="mx-auto aspect-square w-full max-w-36 rounded-lg [image-rendering:pixelated]" />;
}

/**
 * A photo with a pattern over it: held while the watermark goes in, then (`fade`) faded away on the result —
 * the watermark "settling in". The pattern is decorative (not the app's real one), and it's removed once faded
 * so long-press save works on the photo.
 */
function PatternPhoto({ url, fade = false }: { url: string; fade?: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<{ l: number; t: number; w: number; h: number } | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const el = img.current;
    if (!el) return;
    const measure = () => {
      if (el.complete && el.naturalWidth) setBox({ l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    el.addEventListener("load", measure);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("load", measure);
      ro.disconnect();
    };
  }, []);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- blob URL; plain <img> so long-press save works */}
      <img
        ref={img}
        src={url}
        alt=""
        className="absolute inset-0 m-auto max-h-full max-w-full rounded-2xl border border-slate-200 [-webkit-touch-callout:default]"
      />
      {box && !done && (
        <span
          className={`pointer-events-none absolute overflow-hidden rounded-2xl ${fade ? "imprint" : ""}`}
          style={{ left: box.l, top: box.t, width: box.w, height: box.h }}
          onAnimationEnd={() => setDone(true)}
        >
          <DecorPattern />
        </span>
      )}
    </>
  );
}

/** A decorative cell pattern in the app's style (fixed pseudo-random cells + tile grid), filling its parent. */
const DECOR_CELLS = (() => {
  let x = 0x2f6b9d13;
  return Array.from({ length: TILE_CELLS * TILE_CELLS }, () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) % 2;
  });
})();
function DecorPattern() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const s = Math.min(3, window.devicePixelRatio || 1);
      c.width = Math.round((c.clientWidth || 1) * s);
      c.height = Math.round((c.clientHeight || 1) * s);
      const g = c.getContext("2d")!;
      const N = TILE_CELLS;
      const tile = Math.max(c.width, c.height) / 8;
      const cell = tile / N;
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = "rgba(16,185,129,0.34)";
      for (let y = 0; y * cell < c.height; y++)
        for (let x = 0; x * cell < c.width; x++) if (DECOR_CELLS[(y % N) * N + (x % N)]) g.fillRect(x * cell, y * cell, cell + 0.3, cell + 0.3);
      g.strokeStyle = "rgba(16,185,129,0.9)";
      g.lineWidth = s;
      g.beginPath();
      for (let X = 0; X <= c.width; X += tile) {
        g.moveTo(X, 0);
        g.lineTo(X, c.height);
      }
      for (let Y = 0; Y <= c.height; Y += tile) {
        g.moveTo(0, Y);
        g.lineTo(c.width, Y);
      }
      g.stroke();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}

/**
 * Home-screen sample: the real watermarked sample photo, with the app pattern drawn on top and slowly swept in
 * and out. The real cells are 1/256 of the photo — far too fine to see — so they are drawn magnified.
 */
/** Reveal fraction over one 6 s cycle: wait, sweep in, hold, sweep out (eased). */
function revealAt(t: number) {
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  if (t < 0.12) return 0;
  if (t < 0.45) return ease((t - 0.12) / 0.33);
  if (t < 0.62) return 1;
  if (t < 0.95) return 1 - ease((t - 0.62) / 0.33);
  return 0;
}

/** Sample photo size, and the part a later edit would change (the white bag), in 48×64 blocks of the photo. */
const SAMPLE_W = 1125;
const SAMPLE_H = 1500;
const SAMPLE_EDIT = {
  cols: 48,
  rows: 64,
  col0: 9,
  row0: 24,
  mask: [
    ".......#######....",
    "......########....",
    ".....#########....",
    ".....#########....",
    "....##########....",
    "....###########...",
    "....###########...",
    "...##############.",
    "...##############.",
    "..################",
    ".#################",
    ".#################",
    ".#################",
    ".#################",
    ".#################",
    "##################",
    ".#################",
    "..###############.",
    "......#########...",
  ],
};

function SamplePreview({ badge, time }: { badge: string; time: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const layerRef = useRef<HTMLSpanElement>(null);
  // Driven from JS, not CSS: iOS Safari doesn't always repaint a CSS-animated clip-path on a canvas.
  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const p = revealAt((now % 6000) / 6000);
      const clip = `inset(0 ${(1 - p) * 100}% 0 0)`;
      const c = layerRef.current;
      const line = lineRef.current;
      if (c) {
        c.style.clipPath = clip;
        c.style.setProperty("-webkit-clip-path", clip);
      }
      if (line) {
        line.style.left = `${p * 100}%`;
        line.style.opacity = p > 0.01 && p < 0.99 ? "1" : "0";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const N = TILE_CELLS;
    const cells = tileCells();
    // Drawn at the real geometry: a tile is 1/8 of the photo's long side, a cell 1/32 of a tile. The canvas
    // covers the card, and the photo is object-cover'd into it, so everything is mapped through that crop.
    const draw = () => {
      const cw = c.clientWidth || 300;
      const chh = c.clientHeight || 400;
      const scale = Math.min(3, window.devicePixelRatio || 1);
      c.width = Math.round(cw * scale);
      c.height = Math.round(chh * scale);
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      // object-cover of a 3:4 photo
      const k = Math.max(c.width / SAMPLE_W, c.height / SAMPLE_H);
      const ox = (c.width - SAMPLE_W * k) / 2;
      const oy = (c.height - SAMPLE_H * k) / 2;
      const tile = (SAMPLE_H / 8) * k;
      const cell = tile / N;
      // App pattern
      g.fillStyle = "rgba(16,185,129,0.25)";
      for (let y = 0; oy + y * cell < c.height; y++) {
        const Y = oy + y * cell;
        if (Y + cell < 0) continue;
        for (let x = 0; ox + x * cell < c.width; x++) {
          const X = ox + x * cell;
          if (X + cell < 0) continue;
          if (cells[(y % N) * N + (x % N)] > 0) g.fillRect(X, Y, cell + 0.3, cell + 0.3);
        }
      }
      // Tile grid
      g.strokeStyle = "rgba(16,185,129,0.8)";
      g.lineWidth = Math.max(1, scale);
      g.beginPath();
      for (let X = ox; X <= c.width; X += tile) {
        g.moveTo(X, 0);
        g.lineTo(X, c.height);
      }
      for (let Y = oy; Y <= c.height; Y += tile) {
        g.moveTo(0, Y);
        g.lineTo(c.width, Y);
      }
      g.stroke();
      // Edited area (where the white bag is), drawn like the verify screen
      const bw = (SAMPLE_W / SAMPLE_EDIT.cols) * k;
      const bh = (SAMPLE_H / SAMPLE_EDIT.rows) * k;
      const blocks: [number, number][] = [];
      SAMPLE_EDIT.mask.forEach((row, r) =>
        [...row].forEach((ch, col) => {
          if (ch !== "#") return;
          const X = ox + (SAMPLE_EDIT.col0 + col) * bw;
          const Y = oy + (SAMPLE_EDIT.row0 + r) * bh;
          blocks.push([X, Y]);
        }),
      );
      g.fillStyle = "rgba(225,29,72,0.5)";
      for (const [X, Y] of blocks) g.fillRect(X, Y, bw + 0.5, bh + 0.5);
      g.strokeStyle = "rgba(225,29,72,0.95)";
      g.lineWidth = Math.max(1, scale * 0.6);
      for (const [X, Y] of blocks) g.strokeRect(X, Y, bw, bh);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return (
    <span className="relative block w-full flex-1 bg-slate-100">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static sample, no optimisation needed */}
      <img src={SAMPLE_URL} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {/* Pattern and capture time are what verifying reveals, so both are swept in together. */}
      <span ref={layerRef} style={{ clipPath: "inset(0 100% 0 0)" }} className="pointer-events-none absolute inset-0">
        <canvas ref={ref} className="absolute inset-0 h-full w-full" />
        <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/55 px-2 py-1 text-[11px] font-semibold text-white tabular-nums">
          {time}
        </span>
      </span>
      <span
        ref={lineRef}
        style={{ left: 0, opacity: 0 }}
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.9)]"
      />
      <span className="absolute top-2.5 left-2.5 rounded-full bg-emerald-600/90 px-2.5 py-1 text-[11px] font-bold text-white">
        ✓ {badge}
      </span>
    </span>
  );
}

/**
 * App-only full-screen camera. The native preview sits behind a transparent web view, so the shutter and
 * other controls here are ordinary HTML on top of it.
 */
function NativeCamera({
  labels,
  busy,
  onClose,
  onFail,
  onCapture,
}: {
  labels: { shutter: string; close: string; flip: string; working: string };
  busy: boolean;
  onClose: () => void;
  onFail: () => void;
  onCapture: (blob: Blob, when: Date) => void;
}) {
  const [ready, setReady] = useState(false);
  const capturing = useRef(false);
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);

  useEffect(() => {
    let stopped = false;
    const root = document.documentElement;
    root.classList.add("camera-on");
    (async () => {
      try {
        const { CameraPreview } = await import("@capacitor-community/camera-preview");
        await CameraPreview.start({
          position: "rear",
          toBack: true,
          disableAudio: true,
          enableHighResolution: true,
          rotateWhenOrientationChanged: false,
          width: window.screen.width,
          height: window.screen.height,
        });
        if (stopped) await CameraPreview.stop();
        else setReady(true);
      } catch {
        if (!stopped) failRef.current();
      }
    })();
    return () => {
      stopped = true;
      root.classList.remove("camera-on");
      import("@capacitor-community/camera-preview").then(({ CameraPreview }) => CameraPreview.stop().catch(() => {}));
    };
  }, []);

  const shutter = async () => {
    if (capturing.current || !ready) return;
    capturing.current = true;
    const when = new Date();
    try {
      const { CameraPreview } = await import("@capacitor-community/camera-preview");
      const { value } = await CameraPreview.capture({ quality: 95 });
      const blob = await (await fetch(`data:image/jpeg;base64,${value}`)).blob();
      onCapture(blob, when);
    } catch {
      capturing.current = false;
      failRef.current();
    }
  };

  const flip = async () => {
    const { CameraPreview } = await import("@capacitor-community/camera-preview");
    await CameraPreview.flip().catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {busy && (
        <div className="absolute inset-0 grid place-items-center bg-black/70">
          <p className="animate-pulse rounded-full bg-slate-900/80 px-4 py-2 text-sm font-bold text-white shadow-lg">{labels.working}</p>
        </div>
      )}
      <div className="relative flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-8 pt-10 pb-[max(env(safe-area-inset-bottom),24px)]">
        <button onClick={onClose} className="w-14 text-sm font-bold text-white">
          {labels.close}
        </button>
        <button
          onClick={shutter}
          disabled={!ready || busy}
          aria-label={labels.shutter}
          className="grid h-20 w-20 place-items-center rounded-full border-4 border-white bg-white/25 active:scale-95 disabled:opacity-50"
        >
          <span className="h-16 w-16 rounded-full bg-white" />
        </button>
        <button onClick={flip} className="w-14 text-sm font-bold text-white">
          {labels.flip}
        </button>
      </div>
    </div>
  );
}

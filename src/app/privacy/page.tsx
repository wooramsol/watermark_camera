import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "개인정보 처리방침 · Privacy Policy — NoFakeCam",
  description: "NoFakeCam 위조방지 카메라의 개인정보 처리방침",
};

const UPDATED = "2026년 12월 7일";
const UPDATED_EN = "December 7, 2026";
/** Where users can reach the developer. Empty: the contact line is left out. */
const CONTACT = "112__@naver.com";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="text-base font-black text-slate-900">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700">{children}</div>
    </section>
  );
}

export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-16 break-keep">
      <Link href="/" className="-ml-2 inline-flex items-center gap-0.5 rounded-full py-1 pr-2 pl-1 text-sm font-bold text-slate-900 active:bg-slate-200">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 5l-7 7 7 7" />
        </svg>
        NoFakeCam
      </Link>

      <h1 className="mt-4 text-2xl font-black tracking-tight">개인정보 처리방침</h1>
      <p className="mt-1 text-xs text-slate-500">시행일: {UPDATED}</p>
      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        NoFakeCam(위조방지 카메라, 이하 “앱”)은 사진이 촬영 후 수정되지 않았는지 확인할 수 있게 해 주는 카메라입니다. 앱은
        회원가입이 없고, 운영자는 이름·연락처·위치 같은 개인정보를 수집하지 않습니다. 다만 앱(iOS) 첫 화면의 광고는 Google이
        제공하며, Google이 광고를 위해 일부 기기 정보를 받습니다(4항). 아래는 앱이 다루는 정보와 그 방식입니다.
      </p>

      <Section title="1. 사진">
        <p>
          촬영한 사진은 휴대폰 안에서만 처리되며 서버로 전송되지 않습니다. 앱은 사진에 눈에 보이지 않는 무늬를 넣은 뒤 사진
          앱(앨범)에 저장합니다. 저장되는 사진에는 위치(GPS) 등 촬영 정보(EXIF)가 포함되지 않습니다.
        </p>
        <p>검증할 때 고른 사진도 휴대폰 안에서만 분석되며 서버로 전송되지 않습니다.</p>
      </Section>

      <Section title="2. 수정 확인용 지문 (서버에 보관되는 유일한 정보)">
        <p>
          메신저 등으로 보낸 사진이 수정되었는지 확인할 수 있도록, 촬영할 때 사진의 밝기·색·세부 정보를 칸 단위로 요약한
          “지문”을 만들어 서버에 보관합니다.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            지문은 휴대폰에서 <b>암호화된 뒤</b> 전송됩니다. 암호를 푸는 열쇠는 사진 속 무늬에만 들어 있어, 운영자를 포함해
            사진을 가지고 있지 않은 사람은 지문을 열어 볼 수 없습니다.
          </li>
          <li>지문은 사진 번호에서 만든 조회용 값으로만 저장되며, 어떤 사람·기기·계정과도 연결되지 않습니다.</li>
          <li>사진 자체나 사진을 원래대로 되돌릴 수 있는 정보는 보관하지 않습니다.</li>
          <li>
            오프라인에서 촬영하면 암호화된 지문이 휴대폰에 잠시 보관되었다가, 인터넷에 연결되면 전송된 뒤 삭제됩니다.
          </li>
        </ul>
        <p>
          지문은 사진이 나중에 검증될 수 있도록 기간을 정하지 않고 보관합니다. 지문은 개인과 연결되지 않아 특정 사람의 지문을
          찾아 삭제할 수는 없습니다.
        </p>
        <p className="pt-1 font-bold text-slate-900">암호화 방식</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>촬영할 때마다 무작위 64비트 사진 번호를 만들어, 사진 속 무늬에만 넣습니다.</li>
          <li>
            지문은 압축한 뒤 <b>AES-256-GCM</b>으로 암호화합니다. 열쇠는 사진 번호로부터 SHA-256으로 만들며, 휴대폰 밖으로
            나가지 않습니다.
          </li>
          <li>
            서버에는 사진 번호가 아니라, 번호로부터 따로 만든 SHA-256 조회값만 전달됩니다. 이 값으로는 번호나 열쇠를 알아낼 수
            없습니다.
          </li>
          <li>암호화는 휴대폰 운영체제의 표준 암호 기능(Web Crypto)으로 이루어지며, 전송은 HTTPS로 보호됩니다.</li>
          <li>
            iOS 앱은 Apple App Attest로 정품 앱이 올린 지문인지 서버가 확인합니다. 이를 위해 설치마다 앱 인증 키(공개키) 하나를
            서버에 등록하지만, 이 키는 지문과 함께 저장되지 않아 어떤 지문을 누가 올렸는지 알 수 없습니다.
          </li>
        </ul>
      </Section>

      <Section title="3. 권한">
        <ul className="list-disc space-y-1 pl-5">
          <li>카메라: 사진을 촬영하는 데 사용합니다.</li>
          <li>사진 추가: 촬영한 사진을 앨범에 저장하는 데 사용합니다(앨범을 읽지는 않습니다).</li>
          <li>사진 선택: 검증할 때 사용자가 직접 고른 사진 한 장에만 접근합니다.</li>
        </ul>
      </Section>

      <Section title="4. 광고 (Google AdMob)">
        <p>
          앱(iOS)의 첫 화면 아래에는 Google AdMob 배너 광고가 표시되고, 검증 결과 화면을 닫을 때 가끔 전면 광고가 표시됩니다(첫 검증 이후 세 번에 한 번). 촬영 화면, 검증 결과를 보는 동안과 웹사이트에는 광고가 없습니다.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            광고는 <b>맞춤형이 아닌 광고</b>로만 요청합니다. 앱은 다른 앱·웹사이트에서의 활동을 추적하지 않으며, 광고 식별자(IDFA)
            사용 허락을 요청하지 않습니다.
          </li>
          <li>
            광고를 보여 주는 과정에서 Google(미국 Google LLC)이 IP 주소, 기기 종류·운영체제, 앱 내 광고 노출·클릭 정보 등을 받아
            광고 전송, 횟수 제한, 부정 클릭 방지, 광고 성과 측정에 사용할 수 있습니다.
          </li>
          <li>사진, 지문, 검증 결과는 Google에 전달되지 않습니다.</li>
        </ul>
        <p>
          Google이 정보를 다루는 방식은{" "}
          <a href="https://policies.google.com/technologies/partner-sites?hl=ko" className="font-bold text-emerald-700 underline underline-offset-2">
            Google 파트너 사이트·앱의 정보 사용 방식
          </a>
          에서 볼 수 있습니다.
        </p>
      </Section>

      <Section title="5. 외부 서비스">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Vercel(미국 Vercel Inc.): 지문 서버와 웹사이트를 운영합니다. 지문은 Vercel Blob 저장소(서울 리전)에 보관됩니다.
            서버에 요청이 오면 Vercel이 IP 주소·접속 시각 등 일반적인 접속 기록을 남길 수 있습니다.
          </li>
          <li>Apple App Attest(미국 Apple Inc.): iOS 앱이 정품인지 확인하는 인증서를 발급받는 데 사용합니다.</li>
          <li>jsDelivr: 글꼴 파일을 내려받는 데 사용하며, 이 과정에서 IP 주소가 전달될 수 있습니다.</li>
        </ul>
        <p>위 광고(4항) 외에 분석 도구나 추적 기술은 사용하지 않으며, 정보를 판매하지 않습니다.</p>
      </Section>

      <Section title="6. 아동">
        <p>앱은 만 14세 미만 아동을 대상으로 하지 않으며, 아동의 정보를 따로 수집하지 않습니다.</p>
      </Section>

      <Section title="7. 변경">
        <p>이 방침이 바뀌면 이 페이지에 시행일과 함께 알립니다.</p>
        {CONTACT && (
          <p>
            문의: <a href={`mailto:${CONTACT}`} className="font-bold text-emerald-700 underline underline-offset-2">{CONTACT}</a>
          </p>
        )}
      </Section>

      <hr className="my-10 border-slate-200" />

      <div lang="en">
        <h1 className="text-2xl font-black tracking-tight">Privacy Policy</h1>
        <p className="mt-1 text-xs text-slate-500">Effective {UPDATED_EN}</p>
        <p className="mt-4 text-sm leading-relaxed text-slate-700">
          NoFakeCam (“the app”) is a camera that lets anyone check that a photo hasn’t been edited since it was taken. There are
          no accounts, and we don’t collect personal information such as names, contact details or location. The banner ad on
          the iOS app’s home screen is served by Google, which receives some device information to show it (section 4).
        </p>

        <Section title="1. Photos">
          <p>
            Photos are processed on your phone and never uploaded. The app adds an invisible pattern and saves the photo to your
            photo library, without location (GPS) or other EXIF data. Photos you pick for verification are analysed on your phone
            and never uploaded either.
          </p>
        </Section>

        <Section title="2. Edit-check fingerprint (the only thing stored on our server)">
          <p>
            So that copies sent through messengers can be checked for edits, the app makes a “fingerprint” when you take a photo
            — a coarse summary of brightness, colour and detail — and stores it on our server.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              It is <b>encrypted on your phone</b> before upload. The key exists only inside the photo’s pattern, so nobody without
              the photo — including us — can open it.
            </li>
            <li>It is stored under a lookup value derived from the photo’s random id, not linked to any person, device or account.</li>
            <li>The photo itself, or anything it could be rebuilt from, is never stored.</li>
            <li>Taken offline, the encrypted fingerprint waits on your phone until you’re online, then is uploaded and removed.</li>
          </ul>
          <p>
            Fingerprints are kept without a time limit so photos stay verifiable. As they aren’t linked to anyone, we can’t find
            or delete a particular person’s fingerprints.
          </p>
          <p className="pt-1 font-bold text-slate-900">How it’s encrypted</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Each photo gets a random 64-bit id, stored only in the photo’s pattern.</li>
            <li>
              The fingerprint is compressed, then encrypted with <b>AES-256-GCM</b>. The key is derived from the id with SHA-256
              and never leaves your phone.
            </li>
            <li>
              The server only receives a separate SHA-256 lookup value derived from the id, which reveals neither the id nor the
              key.
            </li>
            <li>Encryption uses your phone’s standard crypto (Web Crypto), and uploads go over HTTPS.</li>
            <li>
              The iOS app uses Apple App Attest so the server can confirm a fingerprint came from the genuine app. Each install
              registers one app key (a public key), but it isn’t stored with the fingerprints, so nobody can tell who uploaded
              which.
            </li>
          </ul>
        </Section>

        <Section title="3. Permissions">
          <ul className="list-disc space-y-1 pl-5">
            <li>Camera: to take photos.</li>
            <li>Add to Photos: to save the photos you take (the app doesn’t read your library).</li>
            <li>Photo picker: only the one photo you choose to verify.</li>
          </ul>
        </Section>

        <Section title="4. Ads (Google AdMob)">
          <p>
            The iOS app shows a Google AdMob banner at the bottom of its home screen, and sometimes a full-screen ad when you
            close a verification result (once every three checks, never after the first). There are no ads on the camera
            screen, while a result is shown, or on the website.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Only <b>non-personalized ads</b> are requested. The app doesn’t track you across other apps or websites and doesn’t
              ask for access to the advertising identifier (IDFA).
            </li>
            <li>
              To show ads, Google (Google LLC, USA) may receive your IP address, device type and OS, and ad impressions and
              clicks, and use them to deliver ads, cap frequency, prevent fraud and measure ad performance.
            </li>
            <li>Photos, fingerprints and verification results are never shared with Google.</li>
          </ul>
          <p>
            See{" "}
            <a href="https://policies.google.com/technologies/partner-sites" className="font-bold text-emerald-700 underline underline-offset-2">
              how Google uses information from apps that use its services
            </a>
            .
          </p>
        </Section>

        <Section title="5. Third parties">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Vercel (Vercel Inc., USA) runs the fingerprint server and the website; fingerprints are kept in Vercel Blob storage
              (Seoul region). Vercel may keep standard access logs such as IP address and time of request.
            </li>
            <li>Apple App Attest (Apple Inc., USA) issues the certificate that shows the iOS app is genuine.</li>
            <li>jsDelivr serves the font files and may receive your IP address.</li>
          </ul>
          <p>Apart from the ads above, no analytics or tracking. We don’t sell any information.</p>
        </Section>

        <Section title="6. Children">
          <p>The app isn’t directed at children and doesn’t knowingly collect information from them.</p>
        </Section>

        <Section title="7. Changes">
          <p>Changes to this policy will be posted on this page with a new effective date.</p>
          {CONTACT && (
            <p>
              Contact: <a href={`mailto:${CONTACT}`} className="font-bold text-emerald-700 underline underline-offset-2">{CONTACT}</a>
            </p>
          )}
        </Section>
      </div>
    </main>
  );
}

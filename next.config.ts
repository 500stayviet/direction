import { randomUUID } from "node:crypto";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

/**
 * 빌드마다 한 번 고정하는 공개 버전 표식. Git SHA는 같은 커밋의 재배포에서 같아 쓰지 않는다.
 * 서버·브라우저 번들에 같은 값이 인라인되도록 `env`로만 전달한다.
 */
function resolveBuildId(phase: string): string | undefined {
  if (phase === PHASE_PRODUCTION_BUILD) {
    return process.env.VERCEL_DEPLOYMENT_ID?.trim() || randomUUID();
  }
  if (phase === PHASE_DEVELOPMENT_SERVER) return "development";
  return undefined;
}

const createConfig = (phase: string): NextConfig => ({
  // tesseract.js는 워커/Node 경로가 있어 SSR 번들에 넣으면
  // 컴파일마다 Module not found가 나고 Fast Refresh가 반복된다.
  serverExternalPackages: ["tesseract.js"],
  env: (() => {
    const buildId = resolveBuildId(phase);
    return buildId ? { NEXT_PUBLIC_APP_BUILD_ID: buildId } : {};
  })(),
  async redirects() {
    // 정확한 /navi 루트만 이동한다(/navi/[scheduleId]·/navi/*.png 는 유지). 쿼리는 Next가 보존한다.
    return [{ source: "/navi", destination: "/schedules", permanent: true }];
  },
  async headers() {
    const noStore = [
      {
        key: "Cache-Control",
        value: "public, max-age=0, must-revalidate",
      },
    ];
    return [
      { source: "/splash/:file*", headers: noStore },
      { source: "/icon-192.png", headers: noStore },
      { source: "/icon-512.png", headers: noStore },
      { source: "/icon-1024.png", headers: noStore },
      { source: "/favicon.png", headers: noStore },
      { source: "/icon.svg", headers: noStore },
    ];
  },
});

export default createConfig;

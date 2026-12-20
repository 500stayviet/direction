// Offline, pre-build check. Read only public routing identifiers, never keys.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { checkAlertPreview } from "../src/lib/alertPreviewTarget.mjs";
export { checkAlertPreview };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const failures = checkAlertPreview(process.env);
  if (failures.length) {
    console.error("시험 대상 불일치. 빌드 중단", failures.join(", "));
    process.exitCode = 1;
  } else {
    console.log("시험용 공개 주소와 프로젝트 일치. 키·실제 연결·알림 활성 여부는 별도 확인 필요.");
  }
}

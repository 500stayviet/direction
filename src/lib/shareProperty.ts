import {
  formatDepositRent,
  formatKoreanAmPmTime,
  formatMoney,
  getPropertyMoveInLabel,
  isInsuranceJoined,
  needsJeonseInsurance,
  formatBuildingParking,
  propertyElevatorLabel,
} from "@/lib/format";
import { skipsResidentialExtras, needsRoomBathCounts, formatUnitCountsLine, displayRoomType, needsMaintenanceFee } from "@/lib/constants";
import { buildAgentShareFooterLines } from "@/lib/shareAgentFooter";
import { notesWithDoorPasswords } from "@/lib/propertyPasswords";
import { formatLandAreaLine } from "@/lib/landArea";
import type { Property, User } from "@/lib/types";

const HIDDEN_ADDRESS = "주소 비공개";
// 도로명 + 건물 번호 (테헤란로123, 테헤란로123번지, 가락로12길5-2)
const GLUED_ROAD =
  /^([가-힣][가-힣\d]*(?:로|길))(\d+(?:-\d+)?)(?:번지|번)?(?:[^가-힣\d].*)?$/;
// 법정동·리·가 + 뒤에 붙은 것 (성내동540, 천호동902번지, 을지로3가190)
const GLUED_REGION = /^([가-힣]+\d*(?:동|리|읍|면|가))(.*)$/;
// 숫자가 이름 중간에만 있는 지역·도로명 (역삼1동, 테헤란로123번길)
const CLEAN_NAME = /^[가-힣]+(?:\d+[가-힣]*)*(?:동|가|리|읍|면|로|길)$/;
// 앞에 숫자가 붙은 지역 단위 (종로 3가, 역삼 1동)
const LEADING_UNIT = /^\d+(?:동|가|리|읍|면)$/;
// 괄호 안에서 확인할 수 있는 법정동 표기
const PAREN_REGION = /^[가-힣]+\d*(?:동|리|읍|면|가)$/;
const REGION_TOKEN = /(시|도|구|군|동|리|가|읍|면|로|길)$/;

/**
 * 공유 텍스트의 주소 행용 — 상세 번지(지번·도로명 건물 번호)를 가리고 지역만 남긴다.
 * 숫자가 없으면 그대로, 숫자는 있으나 남길 지역을 확정할 수 없으면 '주소 비공개'.
 */
export function maskAddressDetail(address: string | undefined | null): string {
  const raw = (address ?? "").trim();
  if (!raw) return "-";
  const text = raw.replace(/^\(?\d{5}\)?[\s,]*/, "");
  if (!/\d/.test(text)) return text || HIDDEN_ADDRESS;

  // 괄호는 확인할 수 있는 법정동 표기만 뒤에 붙여 보존하고 나머지는 버린다
  const parens: string[] = [];
  let body = text;
  for (let guard = 0; guard < 10 && /\([^()]*\)/.test(body); guard += 1) {
    body = body.replace(/\(([^()]*)\)/g, (_m, inner: string) => {
      const name = inner.trim();
      if (PAREN_REGION.test(name)) parens.push(`(${name})`);
      return " ";
    });
  }
  body = body.replace(/\(.*$/, " ").replace(/[()]/g, " ");
  // 쉼표 바로 뒤에 붙은 번지(천호동,902-12)도 별도 토큰이 되게 한다
  body = body.replace(/[,，]\s*/g, ", ").trim();

  const kept: string[] = [];
  for (const rawToken of body.split(/\s+/)) {
    const token = rawToken.replace(/[,，.;]+$/, "");
    if (!token) continue;
    if (token === "산" || /^(?:번지|번|지번)$/.test(token)) break;
    if (!/\d/.test(token)) {
      kept.push(token);
      continue;
    }
    // 종로 3가·역삼 1동처럼 숫자가 앞에 오는 지역 단위는 유지
    if (LEADING_UNIT.test(token)) {
      kept.push(token);
      continue;
    }
    const road = token.match(GLUED_ROAD);
    if (road) {
      kept.push(road[1]!);
      break;
    }
    const region = token.match(GLUED_REGION);
    if (region) {
      const [, name, tail] = region;
      if (!tail || !/\d/.test(tail)) {
        kept.push(token);
        continue;
      }
      kept.push(name!);
      break;
    }
    if (CLEAN_NAME.test(token)) {
      kept.push(token);
      continue;
    }
    // 번지로 보이거나 판단할 수 없는 숫자 토큰은 남기지 않는다
    break;
  }
  if (!kept.some((t) => REGION_TOKEN.test(t))) return HIDDEN_ADDRESS;
  return [...kept, ...parens].join(" ").trim();
}

/**
 * 고객 공유용 매물 텍스트.
 * 기본 제외: 호실(옵션으로 포함 가능), 고객정보, 상대부동산·임차인·임대인·고객 전화
 * 포함: 가입자(업장명·이름·전화), 주소·매물 조건, 앱 현장동선
 */
export function buildPropertyShareText(
  properties: Property[],
  agent: Pick<User, "shopName" | "name" | "phone" | "username">,
  options?: {
    excludeNotes?: boolean;
    excludeRoomNo?: boolean;
    /** 주소 행의 상세 번지를 가리고 지역만 표시 (기본 해제) */
    maskLotNumber?: boolean;
  }
): string {
  const excludeNotes = Boolean(options?.excludeNotes);
  const excludeRoomNo = options?.excludeRoomNo !== false;
  const maskLotNumber = Boolean(options?.maskLotNumber);
  const lines: string[] = [];
  lines.push("매물 안내");
  lines.push("");

  properties.forEach((property, index) => {
    if (properties.length > 1) lines.push(`■ ${index + 1}번 매물`);
    lines.push(
      `주소: ${
        maskLotNumber
          ? maskAddressDetail(property.address)
          : property.address?.trim() || "-"
      }`
    );
    if (!excludeRoomNo && property.roomNo?.trim()) {
      lines.push(`호실: ${property.roomNo.trim()}`);
    }

    if (property.arriveTime) {
      lines.push(`방문 약속: ${formatKoreanAmPmTime(property.arriveTime)}`);
    }

    const typeParts = [
      property.roomType === "건물" && property.buildingKind
        ? displayRoomType(property.roomType, property.buildingKind)
        : property.roomType,
      property.roomType === "건물" || property.roomType === "토지"
        ? "매매"
        : property.dealType,
    ].filter(Boolean);
    if (typeParts.length) {
      lines.push(`유형: ${typeParts.join(" · ")}`);
    }

    if (needsRoomBathCounts(property.roomType)) {
      const rooms = property.roomType === "투룸" ? 2 : property.roomCount;
      lines.push(
        `방·화장실: 방 ${rooms ?? "-"}개${property.bathroomCount ? ` · 화장실 ${property.bathroomCount}개` : ""}`
      );
    }
    if (property.usableArea != null) {
      lines.push(`평형 (약): ${property.usableArea}평`);
    }

    if (property.roomType === "토지") {
      if (property.landArea != null) {
        lines.push(`대지면적: ${formatLandAreaLine(property.landArea)}`);
      }
      if (property.landCategory?.trim()) {
        lines.push(`지목: ${property.landCategory.trim()}`);
      }
      if (property.landUse?.trim()) {
        lines.push(`용도지역: ${property.landUse.trim()}`);
      }
    }

    if (property.roomType === "건물") {
      const floorBits = [
        property.floorsBasement != null
          ? `지하 -${property.floorsBasement}`
          : null,
        property.floorsAbove != null ? `지상 ${property.floorsAbove}` : null,
      ].filter(Boolean);
      if (floorBits.length) lines.push(`총층: ${floorBits.join(" · ")}`);
      if (property.landArea != null) {
        lines.push(`토지면적: ${formatLandAreaLine(property.landArea)}`);
      }
      if (property.buildingArea != null) {
        lines.push(`건축면적: ${formatLandAreaLine(property.buildingArea)}`);
      }
      if (property.unitCounts) {
        const units = formatUnitCountsLine(
          property.unitCounts,
          property.buildingKind
        );
        if (units) lines.push(`상가수 및 주택수: ${units}`);
      }
      const parkingLine = formatBuildingParking(
        property.parkingSpacesAbove,
        property.parkingSpacesBasement,
        property.parkingSpaces
      );
      if (parkingLine) {
        lines.push(`주차가능: ${parkingLine}`);
      }
    }

    lines.push(
      `금액: ${formatDepositRent(
        property.roomType === "건물" || property.roomType === "토지"
          ? "매매"
          : property.dealType ?? "",
        property.deposit,
        property.monthlyRent
      )}`
    );

    if (needsMaintenanceFee(property.dealType, property.roomType)) {
      const maint = formatMoney(property.maintenanceFee);
      const includes =
        !skipsResidentialExtras(property.roomType) &&
        property.maintenanceIncludes?.length > 0
          ? ` (${property.maintenanceIncludes.join(", ")})`
          : "";
      lines.push(`관리비: ${maint}${includes}`);
    }

    if (property.roomType !== "토지" && property.roomType !== "건물") {
      const moveIn = getPropertyMoveInLabel(property);
      lines.push(`입주 가능: ${moveIn || "-"}`);
    }
    const showResidential =
      property.roomType !== "토지" &&
      property.roomType !== "건물" &&
      !skipsResidentialExtras(property.roomType);

    if (showResidential) {
      lines.push(`대출: ${property.loanAvailable === "유" ? "가능" : "불가"}`);
      if (needsJeonseInsurance(property.dealType, property.roomType, property.deposit)) {
        const insuranceOn = isInsuranceJoined(property.insuranceType);
        lines.push(
          `보증보험: ${
            insuranceOn
              ? property.insuranceType && property.insuranceType !== "유"
                ? property.insuranceType
                : "가능"
              : "불가"
          }`
        );
      }
    }

    if (property.roomType !== "토지" && property.roomType !== "건물") {
      if (property.parkingType === "유") {
        const parkingBits = ["유"];
        if (property.parkingFeeType === "포함") parkingBits.push("포함");
        else if (property.parkingFeeType === "별도") parkingBits.push("별도");
        if (property.parkingFee != null && property.parkingFee > 0) {
          parkingBits.push(formatMoney(property.parkingFee));
        }
        lines.push(`주차: ${parkingBits.join(" · ")}`);
      } else {
        lines.push("주차: 무");
      }
    }

    if (property.roomType !== "토지") {
      lines.push(`엘리베이터: ${propertyElevatorLabel(property.elevator)}`);
    }

    if (showResidential) {
      if (property.options?.length) {
        lines.push(`옵션: ${property.options.join(", ")}`);
      }
    }

    const memo = notesWithDoorPasswords(property);
    if (!excludeNotes && memo) {
      lines.push(`추가내용: ${memo}`);
    }

    lines.push("");
  });

  lines.push(...buildAgentShareFooterLines(agent));

  return lines.join("\n").trim();
}

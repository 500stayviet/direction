/**
 * 11: 고객 주차 질문 적용 판정(의존성 없음).
 * - 토지·건물: 기존처럼 묻지 않는다.
 * - 매매 고객: 모든 유형에서 묻지 않는다(필수·선택 모두 제외, 매칭에서도 무시).
 * - 월세·전세: 필수로 묻는다. 거래 미정은 기존 동작(묻는다)을 유지한다.
 * 매물 전용 `propertySkipsParkingSelection`과는 별개다.
 */
export function customerAsksParking(
  roomType: string | undefined | null,
  dealType: string | undefined | null
): boolean {
  if (roomType === "토지" || roomType === "건물") return false;
  if (dealType === "매매") return false;
  return true;
}

/** 매칭·표시에서 고객의 주차 희망을 쓰는지(매매·토지·건물이면 무시) */
export function customerParkingMatters(
  customer: { roomType?: string | null; dealType?: string | null }
): boolean {
  return customerAsksParking(customer.roomType, customer.dealType);
}

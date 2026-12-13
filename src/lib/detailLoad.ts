/** 상세 미리보기는 최근 서버 조회가 성공한 현재 계정의 소유 항목만 허용한다. */
export function canPreviewOwnDetail(item: {ownerUserId?: string | null} | undefined, userId: string | null, fresh: boolean): boolean {
  return Boolean(fresh && userId && item?.ownerUserId === userId);
}

/** 조회 실패 시 무한 로딩을 방지한다. 늦은 응답은 호출부에서 반영하지 않는다. */
export function withDetailDeadline<T>(promise: Promise<T>, ms = 15_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("상세 조회 시간이 초과되었습니다.")), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

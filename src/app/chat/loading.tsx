import { AppLoading } from "@/components/AppLoading";
// 목록과 방 화면이 함께 쓰는 경로 로딩 — 어느 쪽인지 알 수 없으므로 중립적인 문구를 쓴다
export default function Loading() { return <AppLoading label="채팅을 불러오는 중입니다."/>; }

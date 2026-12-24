-- 053 되돌리기: 통계 함수와 표를 지운다(쌓인 통계도 함께 사라진다). 앱은 표가 없으면 로그만 남기고 계속 동작한다.
drop function if exists public.ai_assistant_stat_add(text, integer);
drop table if exists public.ai_assistant_daily_stats;

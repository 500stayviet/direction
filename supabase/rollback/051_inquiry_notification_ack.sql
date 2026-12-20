-- 050 순번에 공백이 생기지 않도록 기존 확인 기록은 유지한다. D4 비활성화 후 실행.
drop function if exists public.hide_inquiry_with_notification_count(uuid, uuid, uuid, text);
drop function if exists public.mark_inquiry_read_and_ack(uuid, uuid, uuid[]);
drop function if exists public.ack_inquiry_notifications(uuid, text[]);
drop function if exists public.inquiry_notification_page(uuid, uuid[], integer);
drop function if exists public.inquiry_notification_events(uuid, uuid[]);

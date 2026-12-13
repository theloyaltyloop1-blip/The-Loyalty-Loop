-- Notification kind for the review prompt (20261213120000_review_prompt.sql).
-- Applied on its own: a new enum value cannot be used in the transaction that adds it.
alter type public.notification_kind add value if not exists 'review_prompt';

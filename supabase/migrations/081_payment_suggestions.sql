-- A payment this Mac's model read from an ICICI message no template reads (scripts/lib/moneyModel.mjs)
-- waits in Money to be confirmed: a suggestion of its own kind, whose payload holds the entry, so a
-- yes adds it as the Mac would have. Its evidence says where it came from, never the message.

alter table suggestions drop constraint if exists suggestions_kind_check;
alter table suggestions add constraint suggestions_kind_check check (kind in ('deadline', 'plan', 'paper', 'payment'));

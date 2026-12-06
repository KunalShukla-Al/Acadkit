-- MyTube, the YouTube learning feed that synced its document through this project (067), is
-- gone, and the reminders no longer read the table. Dropping it deletes each account's synced
-- MyTube history, likes and notes.

drop table if exists mytube_sync;

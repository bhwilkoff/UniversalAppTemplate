-- Video together (ADDON-DESIGN.md, "Video together", rule 6): a mark made
-- while the call watches a video keeps the video and its own time, not only
-- the call's. video_src is the video as the room names it (a file's address,
-- archive:<item>, or youtube:<id>); video_at is its seconds. Both stay private
-- to whoever made the mark, under session_marks' existing policies.
--
-- Written and applied December 3, 2026; the panels pass these columns
-- through assets/video-part.js ctx.saveMark (assets/addon.js videoCtx).

alter table public.session_marks
  add column video_src text check (video_src is null or char_length(video_src) between 1 and 2000),
  add column video_at  real check (video_at is null or (video_at >= 0 and video_at <= 86400));

alter table public.session_marks
  add constraint session_marks_video_pair check ((video_src is null) = (video_at is null));

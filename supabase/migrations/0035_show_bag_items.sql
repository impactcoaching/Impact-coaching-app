-- Show checklist (30 Nov 2026): Adam asked to drop the pre-filled list of items from
-- "Pack your show-day bag", as what goes in the bag varies by client. The item itself stays.
-- Only clears the starter wording on items copied from the starter list; anything Adam or a
-- client typed is left alone. Safe to run more than once.
update public.prep_tasks
set detail = null
where source = 'template'
  and title = 'Pack your show-day bag'
  and detail = 'Suit, tan kit, robe, snacks, music, ID and federation card';

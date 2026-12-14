-- Cridem is too slow and has no readable dated articles; the morning run checks it by web search (Ben, 14 Dec 2026).
update public.source_registry set enabled = false, last_error = 'too slow and no dated articles readable; covered by web search (Ben, 14 Dec 2026)'
  where id = 'cridem';

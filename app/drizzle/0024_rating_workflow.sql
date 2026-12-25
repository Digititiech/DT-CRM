-- Ratings get their own workflow (the type itself is added by the seed that runs after migrations).
-- Existing rating forms open a card there, with the score and comment on the card.
UPDATE form SET
  create_type_key = 'rating',
  card_title_template = coalesce(card_title_template, '{name} | {answer.score}/5 | {date}'),
  fields = (
    SELECT jsonb_agg(CASE
      WHEN f->>'key' = 'score' AND f->>'mapsTo' = 'none' THEN jsonb_set(f, '{mapsTo}', '"item.score"')
      WHEN f->>'key' = 'comment' AND f->>'mapsTo' = 'none' THEN jsonb_set(f, '{mapsTo}', '"item.comment"')
      ELSE f END ORDER BY ord)
    FROM jsonb_array_elements(fields) WITH ORDINALITY AS x(f, ord)
  )
WHERE slug = 'rating' AND create_type_key IS NULL;
--> statement-breakpoint
-- The rating rule files the card under «good» or «low».
UPDATE automation_rule SET
  actions = '[{"type":"move_stage","stage":"good"}]'::jsonb || actions,
  else_actions = '[{"type":"move_stage","stage":"bad"}]'::jsonb || else_actions
WHERE name = 'نتيجة التقييم: جوجل إن كان جيداً، وإلا تنبيه المدراء' AND NOT (actions @> '[{"type":"move_stage"}]'::jsonb);

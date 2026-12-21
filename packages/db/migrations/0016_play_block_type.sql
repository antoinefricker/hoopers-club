-- Reference data, not demo data: the play block is enabled for pages and posts like the other
-- built-in block types.
INSERT INTO "layout_block_types" ("content_type", "block_type")
SELECT c.content_type, 'play'
FROM unnest(enum_range(NULL::"public"."layout_content_type")) AS c(content_type)
ON CONFLICT DO NOTHING;

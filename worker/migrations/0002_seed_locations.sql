-- Initial seed: Durham Region (Ontario).
-- id              = slug (URL/topic/R2-safe; primary key).
-- site_code       = EC datamart citypage code (filename stem). Source:
--                   https://collaboration.cmc.ec.gc.ca/cmc/cmos/public_doc/msc-data/citypage-weather/site_list_en.geojson
-- ntfy_topic_base = '<prov>-<city>'; subtopics: '-frost', '-rain', '-snow', '-summary'.
-- province        = two-letter EC province code (used in the datamart URL path).
--
-- Ajax is not a separate EC citypage site; EC folds it under Pickering's
-- forecast. The Ajax row reuses Pickering's site_code so Ajax subscribers get
-- the matching forecast on their own topic. (Slight cost: Pickering's XML is
-- fetched twice per cycle.)
INSERT INTO locations (id, name, site_code, ntfy_topic_base, province, active) VALUES
  ('oshawa',    'Oshawa',    's0000707', 'on-oshawa',    'ON', 1),
  ('whitby',    'Whitby',    's0000708', 'on-whitby',    'ON', 1),
  ('pickering', 'Pickering', 's0000710', 'on-pickering', 'ON', 1),
  ('ajax',      'Ajax',      's0000710', 'on-ajax',      'ON', 1);

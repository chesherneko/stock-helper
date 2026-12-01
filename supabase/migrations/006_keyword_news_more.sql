-- ─────────────────────────────────────────────────────────────
-- 006_keyword_news_more.sql — [공시·테마 레이더] 키워드 뉴스에 키워드 5개 추가
-- (단독·데이터센터·조단위 계약·기술이전·비만)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 실행하세요. (여러 번 실행해도 안전)
-- ─────────────────────────────────────────────────────────────
ALTER TABLE keyword_news_items DROP CONSTRAINT IF EXISTS keyword_news_items_keyword_tag_check;
ALTER TABLE keyword_news_items
  ADD CONSTRAINT keyword_news_items_keyword_tag_check CHECK (
    keyword_tag IN (
      'LEE_JM', 'TRUMP', 'JENSEN_HUANG', 'GLOBAL_DEAL',
      'EXCLUSIVE', 'DATA_CENTER', 'MEGA_CONTRACT', 'TECH_TRANSFER', 'OBESITY'
    )
  );

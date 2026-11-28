-- 관심 동네 별칭(선택): "회사", "부모님 댁"처럼 이용자가 붙이는 이름. 없으면 NULL(기존 행 포함).
-- 길이 제한(neighborhood.alias-max-length, 글자 수)은 애플리케이션에서 검사한다.
ALTER TABLE nbr_interest_neighborhood ADD COLUMN alias varchar(40);

WITH mem AS (
  SELECT m.TEAM_ID, ARRAY_AGG(OBJECT_CONSTRUCT('email', m.EMAIL, 'role', m.ROLE)) AS MEMBERS
  FROM MINERVA_AGENTIC.TEAM_SETUP.TEAM_MEMBER m WHERE m.IS_ACTIVE GROUP BY m.TEAM_ID
),
prod AS (
  SELECT p.TEAM_ID, ARRAY_AGG(OBJECT_CONSTRUCT('productName', p.PRODUCT_NAME, 'displayName', p.DISPLAY_NAME, 'classification', p.CLASSIFICATION, 'status', p.STATUS, 'environment', p.ENV_STAGE, 'stageStatus', p.STAGE_STATUS, 'owner', p.PRODUCT_OWNER, 'owningEntity', p.OWNING_ENTITY, 'description', LEFT(p.DESCRIPTION, 200))) AS PRODUCTS
  FROM MINERVA_AGENTIC.TEAM_SETUP.DATA_PRODUCT p WHERE p.IS_ACTIVE GROUP BY p.TEAM_ID
),
ent AS (
  SELECT ARRAY_AGG(OBJECT_CONSTRUCT('code', e.ENTITY_CODE, 'name', e.DISPLAY_NAME, 'level', e.ENTITY_LEVEL, 'parent', e.PARENT_CODE, 'aliases', e.ALIASES)) AS ENTITIES
  FROM MINERVA_AGENTIC.TEAM_SETUP.V_OWNING_ENTITY e
)
-- Pre-aggregated joins, not correlated subqueries: a team with no products or members gets [] (a correlated
-- ARRAY_AGG subquery fails with "NULL result in a non-nullable column" once such a team exists).
SELECT t.TEAM_NAME, t.AREA_CODE, t.SUBGROUP, t.PURPOSE, t.ENV_STAGE, t.STAGE_STATUS,
  TO_JSON(COALESCE(mem.MEMBERS, ARRAY_CONSTRUCT())) AS MEMBERS_JSON,
  TO_JSON(COALESCE(prod.PRODUCTS, ARRAY_CONSTRUCT())) AS PRODUCTS_JSON,
  TO_JSON(COALESCE(ent.ENTITIES, ARRAY_CONSTRUCT())) AS OWNING_ENTITIES
FROM MINERVA_AGENTIC.TEAM_SETUP.TEAM t
LEFT JOIN mem ON mem.TEAM_ID = t.TEAM_ID
LEFT JOIN prod ON prod.TEAM_ID = t.TEAM_ID
CROSS JOIN ent
WHERE t.IS_ACTIVE AND ('{{ String($json.teamName || '').replace(/'/g, '') }}' = '' OR t.TEAM_NAME ILIKE '%{{ String($json.teamName || '').replace(/'/g, '') }}%')
ORDER BY t.TEAM_NAME

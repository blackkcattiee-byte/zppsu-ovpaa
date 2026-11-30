-- Turn the 2000–2026 demo faculty placeholders into clearly marked sample data,
-- assign them to their department's programs, then fill programs to ten records.
WITH names(employee_no, full_name, sample_year) AS (VALUES
 ('DEMO-F-2000','Sample Faculty 2000 — Alex Demo',2000),
 ('DEMO-F-2001','Sample Faculty 2001 — Jamie Demo',2001),
 ('DEMO-F-2002','Sample Faculty 2002 — Riley Demo',2002),
 ('DEMO-F-2003','Sample Faculty 2003 — Morgan Demo',2003),
 ('DEMO-F-2004','Sample Faculty 2004 — Casey Demo',2004),
 ('DEMO-F-2005','Sample Faculty 2005 — Jordan Demo',2005),
 ('DEMO-F-2006','Sample Faculty 2006 — Taylor Demo',2006),
 ('DEMO-F-2007','Sample Faculty 2007 — Avery Demo',2007),
 ('DEMO-F-2008','Sample Faculty 2008 — Cameron Demo',2008),
 ('DEMO-F-2009','Sample Faculty 2009 — Quinn Demo',2009),
 ('DEMO-F-2010','Sample Faculty 2010 — Drew Demo',2010),
 ('DEMO-F-2011','Sample Faculty 2011 — Skyler Demo',2011),
 ('DEMO-F-2012','Sample Faculty 2012 — Robin Demo',2012),
 ('DEMO-F-2013','Sample Faculty 2013 — Parker Demo',2013),
 ('DEMO-F-2014','Sample Faculty 2014 — Hayden Demo',2014),
 ('DEMO-F-2015','Sample Faculty 2015 — Kendall Demo',2015),
 ('DEMO-F-2016','Sample Faculty 2016 — Finley Demo',2016),
 ('DEMO-F-2017','Sample Faculty 2017 — Remy Demo',2017),
 ('DEMO-F-2018','Sample Faculty 2018 — Logan Demo',2018),
 ('DEMO-F-2019','Sample Faculty 2019 — Sasha Demo',2019),
 ('DEMO-F-2020','Sample Faculty 2020 — Devin Demo',2020),
 ('DEMO-F-2021','Sample Faculty 2021 — Blair Demo',2021),
 ('DEMO-F-2022','Sample Faculty 2022 — Rowan Demo',2022),
 ('DEMO-F-2023','Sample Faculty 2023 — Ellis Demo',2023),
 ('DEMO-F-2024','Sample Faculty 2024 — Corey Demo',2024),
 ('DEMO-F-2025','Sample Faculty 2025 — Dakota Demo',2025),
 ('DEMO-F-2026','Sample Faculty 2026 — Reese Demo',2026)
)
UPDATE faculty f
SET full_name = n.full_name,
    application_date = make_date(n.sample_year, 1, 1)
FROM names n
WHERE f.employee_no = n.employee_no;

-- Assign the demo records to available programs without taking a program above
-- its ten-faculty limit. Years without available slots remain visible by year.
WITH program_counts AS (
 SELECT p.id, p.department_id,
        COUNT(f.id) FILTER (WHERE COALESCE(f.employee_no, '') NOT LIKE 'DEMO-F-%' AND COALESCE(f.employee_no, '') NOT LIKE 'SAMPLE-F-%')::int AS current_count
 FROM programs p
 LEFT JOIN faculty f ON f.program_id = p.id
 GROUP BY p.id, p.department_id
), program_slots AS (
 SELECT pc.id AS program_id, pc.department_id, slot_no,
        ROW_NUMBER() OVER (PARTITION BY pc.department_id ORDER BY slot_no, pc.id) AS department_slot
 FROM program_counts pc
 CROSS JOIN LATERAL generate_series(pc.current_count, 9) AS slots(slot_no)
 WHERE pc.current_count < 10
), ranked_demo AS (
 SELECT f.id, f.department_id,
        ROW_NUMBER() OVER (PARTITION BY f.department_id ORDER BY f.application_date, f.employee_no) AS department_slot
 FROM faculty f
 WHERE f.employee_no LIKE 'DEMO-F-%'
), assignments AS (
 SELECT demo.id AS faculty_id, slots.program_id
 FROM ranked_demo demo
 JOIN program_slots slots USING (department_id, department_slot)
)
UPDATE faculty f
SET program_id = assignments.program_id,
    campus_id = COALESCE(
      (SELECT pc.campus_id FROM program_campuses pc WHERE pc.program_id = assignments.program_id ORDER BY pc.campus_id LIMIT 1),
      (SELECT c.id FROM campuses c WHERE c.name = 'Main Campus' LIMIT 1)
    )
FROM assignments
WHERE f.id = assignments.faculty_id;

-- Populate every program with sample entries up to ten total records. The sample
-- names are labeled and must not be treated as the university's real faculty roster.
WITH program_counts AS (
 SELECT p.id AS program_id, p.department_id, COUNT(f.id)::int AS current_count
 FROM programs p
 LEFT JOIN faculty f ON f.program_id = p.id
 GROUP BY p.id, p.department_id
), sample_slots AS (
 SELECT pc.program_id, pc.department_id, slot_no
 FROM program_counts pc
 CROSS JOIN LATERAL generate_series(1, 10 - pc.current_count) AS slots(slot_no)
 WHERE pc.current_count < 10
), numbered_slots AS (
 SELECT s.*,
        ROW_NUMBER() OVER (ORDER BY s.program_id, s.slot_no) AS sample_number
 FROM sample_slots s
)
INSERT INTO faculty (employee_no, full_name, department_id, program_id, campus_id, appointment_type, academic_rank, application_date)
SELECT 'SAMPLE-F-' || s.program_id || '-' || LPAD(s.slot_no::text, 2, '0'),
       'Sample Faculty ' || LPAD(s.sample_number::text, 4, '0') || ' — ' ||
         (ARRAY['Alex','Bailey','Casey','Devin','Emery','Finley','Gray','Harper','Indigo','Jamie','Kai','Logan','Morgan','Noel','Oakley','Parker','Quinn','Riley','Skyler','Taylor'])[((s.sample_number - 1) % 20) + 1] || ' ' ||
         (ARRAY['Demo','Example','Fiction','Placeholder','Sample'])[((s.sample_number - 1) % 5) + 1],
       s.department_id, s.program_id,
       COALESCE(
         (SELECT pc.campus_id FROM program_campuses pc WHERE pc.program_id = s.program_id ORDER BY pc.campus_id LIMIT 1),
         (SELECT c.id FROM campuses c WHERE c.name = 'Main Campus' LIMIT 1)
       ),
       CASE WHEN s.slot_no % 4 = 0 THEN 'visiting' ELSE 'regular' END,
       CASE WHEN s.slot_no % 3 = 0 THEN 'Assistant Professor' ELSE 'Instructor' END,
       make_date(2000 + ((s.sample_number - 1) % 27)::int, 1, 1)
FROM numbered_slots s
ON CONFLICT (employee_no) DO NOTHING;

-- S.Y. 2025–2026 course poster. Major choices reuse existing program IDs
-- where possible to preserve links from historical records.
UPDATE campuses SET name = 'Vitali Gregorio Campus' WHERE name = 'Vitalli Gregorio Campus'
    AND NOT EXISTS (SELECT 1 FROM campuses WHERE name = 'Vitali Gregorio Campus');

WITH aliases(old_name, new_name) AS (VALUES
    ('Bachelor of Elementary Education (BEEd)', 'Bachelor of Elementary Education'),
    ('Bachelor of Secondary Education (BSEd)', 'Bachelor of Secondary Education'),
    ('Bachelor of Technical-Vocational Teacher Education (BTVTEd)', 'Bachelor of Technical-Vocational Teacher Education'),
    ('Bachelor of Technology and Livelihood Education (BTLEd)', 'Bachelor of Technology and Livelihood Education'),
    ('Bachelor of Arts in Filipino', 'Batsilyer ng Sining sa Filipino'),
    ('Bachelor of Technical-Vocational Teacher Education — Major in Garments, Fashion and Design',
     'Bachelor of Technical-Vocational Teacher Education — Major in Garments, Fashion, and Design')
)
UPDATE programs p SET name = aliases.new_name FROM aliases
WHERE p.name = aliases.old_name AND NOT EXISTS (
    SELECT 1 FROM programs other WHERE other.department_id = p.department_id AND other.name = aliases.new_name
);

CREATE TEMP TABLE poster_programs (
    department text NOT NULL, program text NOT NULL, degree_level text NOT NULL, major text, campus text NOT NULL
) ON COMMIT DROP;
INSERT INTO poster_programs VALUES
    ('Graduate Programs', 'Doctor of Technology Management', 'doctorate', NULL, 'Main Campus'),
    ('Graduate Programs', 'Doctor of Technology Education', 'doctorate', NULL, 'Main Campus'),
    ('Graduate Programs', 'Doctor of Education', 'doctorate', 'Educational Administration and Supervision', 'Main Campus'),
    ('Graduate Programs', 'Doctor of Education', 'doctorate', 'Curriculum Development', 'Main Campus'),
    ('Graduate Programs', 'Doctor of Education', 'doctorate', 'Learning and Instruction', 'Main Campus'),
    ('Graduate Programs', 'Master of Technology Education', 'masters', NULL, 'Main Campus'),
    ('Graduate Programs', 'Master of Technology', 'masters', NULL, 'Main Campus'),
    ('Graduate Programs', 'Master of Arts in Education', 'masters', 'Educational Administration and Supervision', 'Main Campus'),
    ('Graduate Programs', 'Master of Arts in Education', 'masters', 'Mathematics', 'Main Campus'),
    ('Graduate Programs', 'Master of Arts in Education', 'masters', 'Curriculum and Instructional Development', 'Main Campus'),
    ('Graduate Programs', 'Master of Arts in Teaching Vocational Education', 'masters', 'Home Economics', 'Main Campus'),
    ('Graduate Programs', 'Master of Arts in Teaching Vocational Education', 'masters', 'Technology and Livelihood Education', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Elementary Education', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Secondary Education', 'baccalaureate', 'Mathematics', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Secondary Education', 'baccalaureate', 'English', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Heating, Ventilation, and Air-Conditioning Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Automotive Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Civil Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Drafting Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Electrical Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Electronics Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Food and Services Management', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Garments, Fashion, and Design', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Mechanical Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Welding and Fabrication Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Home Economics', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Industrial Arts', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Information Communication Technology', 'Main Campus'),
    ('College of Physical Education and Sports', 'Bachelor of Physical Education (BPED)', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Physical Education and Sports', 'Bachelor of Science in Exercise and Sports Sciences', 'baccalaureate', 'Fitness and Sports Coaching', 'Main Campus'),
    ('College of Physical Education and Sports', 'Bachelor of Science in Exercise and Sports Sciences', 'baccalaureate', 'Fitness and Sports Management', 'Main Campus'),
    ('College of Maritime Education', 'Bachelor of Science in Marine Engineering', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Information and Computing Sciences', 'Bachelor of Science in Information Technology', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Information and Computing Sciences', 'Bachelor of Science in Information Systems', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor of Science in Civil Engineering', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Apparel and Fashion Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Architectural Drafting Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Automotive Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Civil Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Computer Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electrical Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electronics Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Heating, Ventilation, Air Conditioning, and Refrigeration Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Mechanical Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Mechatronics Technology', 'Main Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Power Plant Technology', 'Main Campus'),
    ('College of Arts, Humanities, and Social Sciences', 'Bachelor of Science in Development Communication', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Arts, Humanities, and Social Sciences', 'Batsilyer ng Sining sa Filipino', 'baccalaureate', NULL, 'Main Campus'),
    ('College of Arts, Humanities, and Social Sciences', 'Bachelor in Fine Arts', 'baccalaureate', 'Industrial Design', 'Main Campus'),
    ('School of Business Administration', 'Bachelor of Science in Entrepreneurship', 'baccalaureate', NULL, 'Main Campus'),
    ('School of Business Administration', 'Bachelor of Science in Hospitality Management', 'baccalaureate', NULL, 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Automotive Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Electronics Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Electrical Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Food Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Garments and Textiles Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Associate in Industrial Technology', 'associate', 'Refrigeration and Air-Conditioning Technology', 'Main Campus'),
    ('Institute of Technical Education', '2-Year Trade Technical Education', 'trade', 'Architectural Drafting Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Automotive Engineering Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Civil Engineering Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Electrical Engineering Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Hospitality Management Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Electronics and Communication Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Food Production and Services Management Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Garments, Fashion and Design Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Information Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Diploma of Technology', 'diploma', 'Mechanical Engineering Technology', 'Main Campus'),
    ('Institute of Technical Education', '3-Year Trade Industrial Technical Education', 'trade', 'Welding and Fabrication Technology', 'Main Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Home Economics', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Computer Technology', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Automotive Technology', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electrical Technology', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electronics Technology', 'Vitali Gregorio Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Kabasalan Katrina Balladares Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Apparel and Fashion Technology', 'Kabasalan Katrina Balladares Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Automotive Technology', 'Kabasalan Katrina Balladares Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electrical Technology', 'Kabasalan Katrina Balladares Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Food and Service Management', 'Kabasalan Katrina Balladares Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Garments, Fashion, and Design', 'Kabasalan Katrina Balladares Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Computer Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electrical Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Mechanical Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Mechanical Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Electrical Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Food and Service Management', 'Siay Timuay Tubod M. Mandi Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Information Communication Technology', 'Siay Timuay Tubod M. Mandi Campus'),
    ('School of Business Administration', 'Bachelor of Science in Entrepreneurship', 'baccalaureate', NULL, 'Malangas Ana M. Bacquial Campus'),
    ('School of Business Administration', 'Bachelor of Science in Hospitality Management', 'baccalaureate', NULL, 'Malangas Ana M. Bacquial Campus'),
    ('College of Teacher Education', 'Bachelor of Technical-Vocational Teacher Education', 'baccalaureate', 'Food and Service Management', 'Bayog Campus'),
    ('College of Teacher Education', 'Bachelor of Technology and Livelihood Education', 'baccalaureate', 'Information Communication Technology', 'Bayog Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Computer Technology', 'Bayog Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Bayog Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Computer Technology', 'Malangas Ana M. Bacquial Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electrical Technology', 'Malangas Ana M. Bacquial Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Culinary Technology', 'Malangas Ana M. Bacquial Campus'),
    ('College of Engineering and Technology', 'Bachelor in Industrial Technology', 'baccalaureate', 'Electronics Technology', 'Malangas Ana M. Bacquial Campus');

INSERT INTO campuses (name, campus_type)
SELECT DISTINCT campus, CASE WHEN campus = 'Main Campus' THEN 'main' ELSE 'extension' END FROM poster_programs
ON CONFLICT (name) DO NOTHING;
INSERT INTO departments (name) SELECT DISTINCT department FROM poster_programs ON CONFLICT DO NOTHING;
INSERT INTO programs (department_id, name, degree_level)
SELECT DISTINCT d.id, v.name, x.degree_level
FROM poster_programs x JOIN departments d ON d.name = x.department
CROSS JOIN LATERAL (VALUES (x.program), (x.program || ' — Major in ' || x.major)) v(name)
WHERE v.name IS NOT NULL ON CONFLICT (department_id, name) DO NOTHING;

INSERT INTO program_campuses (program_id, campus_id)
SELECT DISTINCT p.id, c.id FROM poster_programs x
JOIN campuses c ON c.name = x.campus JOIN departments d ON d.name = x.department
JOIN programs p ON p.department_id = d.id AND p.name IN (x.program, x.program || ' — Major in ' || x.major)
ON CONFLICT DO NOTHING;

CREATE TABLE program_catalog_choices (
    campus_id bigint NOT NULL,
    program_id bigint NOT NULL,
    choice_program_id bigint NOT NULL,
    major_name text,
    exam_name text,
    exam_source text,
    PRIMARY KEY (campus_id, choice_program_id),
    FOREIGN KEY (program_id, campus_id) REFERENCES program_campuses (program_id, campus_id),
    FOREIGN KEY (choice_program_id, campus_id) REFERENCES program_campuses (program_id, campus_id),
    CHECK ((exam_name IS NULL) = (exam_source IS NULL)),
    CHECK ((major_name IS NULL) = (program_id = choice_program_id))
);
CREATE INDEX program_catalog_offering_idx ON program_catalog_choices (program_id, campus_id);

INSERT INTO program_catalog_choices (campus_id, program_id, choice_program_id, major_name, exam_name, exam_source)
SELECT c.id, p.id, choice.id, x.major, exam.name,
    CASE exam.name
        WHEN 'Licensure Examination for Professional Teachers' THEN 'https://www.prc.gov.ph/index.php/node/8115'
        WHEN 'Civil Engineers Licensure Examination' THEN 'https://www.prc.gov.ph/uploaded/documents/CIVIL%20ENGINEERING%20LAW.pdf'
        WHEN 'MARINA Officer in Charge of an Engineering Watch Assessment' THEN
            'https://stcw.marina.gov.ph/wp-content/uploads/2025/05/List%20of%20MHEIs%20as%20of%2016%20May%202025.pdf'
    END
FROM poster_programs x JOIN campuses c ON c.name = x.campus JOIN departments d ON d.name = x.department
JOIN programs p ON p.department_id = d.id AND p.name = x.program
JOIN programs choice ON choice.department_id = d.id AND choice.name = concat(x.program, ' — Major in ' || x.major)
CROSS JOIN LATERAL (VALUES (CASE
    WHEN x.program IN ('Bachelor of Elementary Education', 'Bachelor of Secondary Education',
        'Bachelor of Technical-Vocational Teacher Education', 'Bachelor of Technology and Livelihood Education',
        'Bachelor of Physical Education (BPED)') THEN 'Licensure Examination for Professional Teachers'
    WHEN x.program = 'Bachelor of Science in Civil Engineering' THEN 'Civil Engineers Licensure Examination'
    WHEN x.program = 'Bachelor of Science in Marine Engineering' THEN 'MARINA Officer in Charge of an Engineering Watch Assessment'
END)) exam(name);

CREATE VIEW program_catalog_offerings AS
SELECT DISTINCT campus_id, program_id FROM program_catalog_choices;

UPDATE programs p SET board_exam = TRUE
WHERE EXISTS (SELECT 1 FROM program_catalog_choices x WHERE x.exam_source IS NOT NULL
    AND p.id IN (x.program_id, x.choice_program_id));

ALTER TABLE program_accreditations DROP CONSTRAINT program_accreditations_status_check;
ALTER TABLE program_accreditations ADD CONSTRAINT program_accreditations_status_check
    CHECK (status IN ('unverified', 'current', 'candidate', 'expired', 'planned'));
INSERT INTO program_accreditations (program_id, campus_id, accreditation_year, accreditation_level, status, notes)
SELECT x.program_id, x.campus_id, 2025, 'Unverified', 'unverified',
    'Offering listed in the ZPPSU S.Y. 2025–2026 poster. Official accreditation has not been verified.'
FROM program_catalog_offerings x
WHERE NOT EXISTS (
    SELECT 1 FROM program_accreditations a WHERE a.program_id = x.program_id AND a.campus_id = x.campus_id
        AND a.deleted_at IS NULL
) ON CONFLICT DO NOTHING;

CREATE TABLE faculty_roster_assignments (
    faculty_id bigint NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
    campus_id bigint NOT NULL,
    program_id bigint NOT NULL,
    major_id bigint,
    PRIMARY KEY (faculty_id, campus_id, program_id),
    FOREIGN KEY (program_id, campus_id) REFERENCES program_campuses (program_id, campus_id),
    FOREIGN KEY (campus_id, major_id) REFERENCES program_catalog_choices (campus_id, choice_program_id)
);
CREATE INDEX faculty_roster_offering_idx ON faculty_roster_assignments (campus_id, program_id);

INSERT INTO faculty_roster_assignments (faculty_id, campus_id, program_id, major_id)
SELECT f.id, f.campus_id, COALESCE(choice.program_id, f.program_id),
    CASE WHEN choice.major_name IS NOT NULL THEN choice.choice_program_id END
FROM faculty f JOIN program_campuses pc ON pc.campus_id = f.campus_id AND pc.program_id = f.program_id
LEFT JOIN program_catalog_choices choice ON choice.campus_id = pc.campus_id AND choice.choice_program_id = pc.program_id
WHERE f.deleted_at IS NULL ON CONFLICT DO NOTHING;

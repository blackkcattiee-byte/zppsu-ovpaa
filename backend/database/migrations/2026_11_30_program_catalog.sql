-- ZPPSU academic program catalog from the supplied college and extension list.
-- Majors are represented as program choices with a readable major suffix,
-- using the existing programs table so faculty records remain analyzable by ID.
UPDATE programs SET name = 'Bachelor of Elementary Education'
WHERE name = 'Bachelor of Elementary Education (BEEd)'
  AND department_id = (SELECT id FROM departments WHERE name = 'College of Teacher Education')
  AND NOT EXISTS (SELECT 1 FROM programs canonical WHERE canonical.department_id = programs.department_id AND canonical.name = 'Bachelor of Elementary Education');
UPDATE programs SET name = 'Bachelor of Secondary Education'
WHERE name = 'Bachelor of Secondary Education (BSEd)'
  AND department_id = (SELECT id FROM departments WHERE name = 'College of Teacher Education')
  AND NOT EXISTS (SELECT 1 FROM programs canonical WHERE canonical.department_id = programs.department_id AND canonical.name = 'Bachelor of Secondary Education');

WITH catalog(department_name, program_name, degree_level, major_name) AS (VALUES
 ('Graduate Programs','Doctor of Technology Management','doctorate',NULL),
 ('Graduate Programs','Doctor of Technology Education','doctorate',NULL),
 ('Graduate Programs','Doctor of Education','doctorate','Educational Administration and Supervision'),
 ('Graduate Programs','Doctor of Education','doctorate','Curriculum Development'),
 ('Graduate Programs','Doctor of Education','doctorate','Learning and Instruction'),
 ('Graduate Programs','Master of Technology Education','masters',NULL),
 ('Graduate Programs','Master of Technology','masters',NULL),
 ('Graduate Programs','Master of Arts in Education','masters','Educational Administration and Supervision'),
 ('Graduate Programs','Master of Arts in Education','masters','Mathematics'),
 ('Graduate Programs','Master of Arts in Education','masters','Curriculum and Instructional Development'),
 ('Graduate Programs','Master of Arts in Teaching Vocational Education','masters','Home Economics'),
 ('Graduate Programs','Master of Arts in Teaching Vocational Education','masters','Technology and Livelihood Education'),
 ('College of Teacher Education','Bachelor of Elementary Education','baccalaureate',NULL),
 ('College of Teacher Education','Bachelor of Secondary Education','baccalaureate','Mathematics'),
 ('College of Teacher Education','Bachelor of Secondary Education','baccalaureate','English'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Heating, Ventilation, and Air-Conditioning Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Automotive Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Civil Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Drafting Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Electrical Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Electronics Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Food and Services Management'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Garments, Fashion, and Design'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Mechanical Technology'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education','baccalaureate','Welding and Fabrication Technology'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education','baccalaureate','Home Economics'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education','baccalaureate','Industrial Arts'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education','baccalaureate','Information Communication Technology'),
 ('College of Physical Education and Sports','Bachelor of Physical Education (BPED)','baccalaureate',NULL),
 ('College of Physical Education and Sports','Bachelor of Science in Exercise and Sports Sciences','baccalaureate','Fitness and Sports Coaching'),
 ('College of Physical Education and Sports','Bachelor of Science in Exercise and Sports Sciences','baccalaureate','Fitness and Sports Management'),
 ('College of Maritime Education','Bachelor of Science in Marine Engineering','baccalaureate',NULL),
 ('College of Information and Computing Sciences','Bachelor of Science in Information Technology','baccalaureate',NULL),
 ('College of Information and Computing Sciences','Bachelor of Science in Information Systems','baccalaureate',NULL),
 ('College of Engineering and Technology','Bachelor of Science in Civil Engineering','baccalaureate',NULL),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Apparel and Fashion Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Architectural Drafting Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Automotive Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Civil Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Computer Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Culinary Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Electrical Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Electronics Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Heating, Ventilation, Air Conditioning, and Refrigeration Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Mechanical Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Mechatronics Technology'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology','baccalaureate','Power Plant Technology'),
 ('College of Arts, Humanities, and Social Sciences','Bachelor of Science in Development Communication','baccalaureate',NULL),
 ('College of Arts, Humanities, and Social Sciences','Bachelor of Arts in Filipino','baccalaureate',NULL),
 ('College of Arts, Humanities, and Social Sciences','Bachelor in Fine Arts','baccalaureate','Industrial Design'),
 ('School of Business Administration','Bachelor of Science in Entrepreneurship','baccalaureate',NULL),
 ('School of Business Administration','Bachelor of Science in Hospitality Management','baccalaureate',NULL),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Automotive Technology'),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Electronics Technology'),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Electrical Technology'),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Food Technology'),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Garments and Textiles Technology'),
 ('Institute of Technical Education','2-Year Associate in Industrial Technology','associate','Refrigeration and Air-Conditioning Technology'),
 ('Institute of Technical Education','2-Year Trade Technical Education','trade','Architectural Drafting Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Automotive Engineering Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Civil Engineering Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Electrical Engineering Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Hospitality Management Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Electronics and Communication Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Food Production and Services Management Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Garments, Fashion and Design Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Information Technology'),
 ('Institute of Technical Education','3-Year Diploma of Technology','diploma','Mechanical Engineering Technology'),
 ('Institute of Technical Education','3-Year Trade Industrial Technical Education','trade','Welding and Fabrication Technology')
)
INSERT INTO programs (department_id, name, degree_level, board_exam)
SELECT d.id,
       c.program_name || CASE WHEN c.major_name IS NULL THEN '' ELSE ' — Major in ' || c.major_name END,
       c.degree_level,
       FALSE
FROM catalog c
JOIN departments d ON d.name = c.department_name
ON CONFLICT (department_id, name) DO NOTHING;

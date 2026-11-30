-- Preserve the extension-campus program offerings from the supplied ZPPSU list.
-- Programs remain grouped under their academic departments; campus availability
-- is recorded separately for reporting and future campus-specific filters.
WITH extension_offerings(department_name, program_name, degree_level, campus_name) AS (VALUES
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Home Economics','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Automotive Technology','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electronics Technology','baccalaureate','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Apparel and Fashion Technology','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Automotive Technology','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Garments, Fashion and Design','baccalaureate','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Mechanical Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Mechanical Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Electrical Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Information Communication Technology','baccalaureate','Siay Timuay Tubod M. Mandi Campus'),
 ('School of Business Administration','Bachelor of Science in Entrepreneurship','baccalaureate','Malangas Ana M. Bacquial Campus'),
 ('School of Business Administration','Bachelor of Science in Hospitality Management','baccalaureate','Malangas Ana M. Bacquial Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','baccalaureate','Bayog Campus'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Information Communication Technology','baccalaureate','Bayog Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','baccalaureate','Bayog Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','baccalaureate','Bayog Campus')
), distinct_programs AS (
 SELECT DISTINCT department_name, program_name, degree_level FROM extension_offerings
)
INSERT INTO programs (department_id, name, degree_level, board_exam)
SELECT d.id, p.program_name, p.degree_level, FALSE
FROM distinct_programs p
JOIN departments d ON d.name = p.department_name
ON CONFLICT (department_id, name) DO NOTHING;

WITH extension_offerings(department_name, program_name, campus_name) AS (VALUES
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Home Economics','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Automotive Technology','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electronics Technology','Vitalli Gregorio Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Apparel and Fashion Technology','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Automotive Technology','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','Kabasalan Katrina Balladares Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','Kabasalan Katrina Balladares Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Garments, Fashion and Design','Kabasalan Katrina Balladares Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Electrical Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Mechanical Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Mechanical Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Electrical Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','Siay Timuay Tubod M. Mandi Campus'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Information Communication Technology','Siay Timuay Tubod M. Mandi Campus'),
 ('School of Business Administration','Bachelor of Science in Entrepreneurship','Malangas Ana M. Bacquial Campus'),
 ('School of Business Administration','Bachelor of Science in Hospitality Management','Malangas Ana M. Bacquial Campus'),
 ('College of Teacher Education','Bachelor of Technical-Vocational Teacher Education — Major in Food and Service Management','Bayog Campus'),
 ('College of Teacher Education','Bachelor of Technology and Livelihood Education — Major in Information Communication Technology','Bayog Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Computer Technology','Bayog Campus'),
 ('College of Engineering and Technology','Bachelor in Industrial Technology — Major in Culinary Technology','Bayog Campus')
)
INSERT INTO program_campuses (program_id, campus_id)
SELECT p.id, c.id
FROM extension_offerings o
JOIN departments d ON d.name = o.department_name
JOIN programs p ON p.department_id = d.id AND p.name = o.program_name
JOIN campuses c ON c.name = o.campus_name
ON CONFLICT DO NOTHING;

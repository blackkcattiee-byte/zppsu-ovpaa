// Faculty-directory filter catalog, grouped by the department names used in
// the database. Major-specific entries are kept as distinct choices.
export const PROGRAM_CATALOG = {
  'Graduate Programs': [
    'Doctor of Technology Management',
    'Doctor of Technology Education',
    'Doctor of Education — Major in Educational Administration and Supervision',
    'Doctor of Education — Major in Curriculum Development',
    'Doctor of Education — Major in Learning and Instruction',
    'Master of Technology Education',
    'Master of Technology',
    'Master of Arts in Education — Major in Educational Administration and Supervision',
    'Master of Arts in Education — Major in Mathematics',
    'Master of Arts in Education — Major in Curriculum and Instructional Development',
    'Master of Arts in Teaching Vocational Education — Major in Home Economics',
    'Master of Arts in Teaching Vocational Education — Major in Technology and Livelihood Education',
  ],
  'College of Teacher Education': [
    'Bachelor of Elementary Education',
    'Bachelor of Secondary Education — Major in Mathematics',
    'Bachelor of Secondary Education — Major in English',
    ...['Heating, Ventilation, and Air-Conditioning Technology', 'Automotive Technology', 'Civil Technology', 'Drafting Technology', 'Electrical Technology', 'Electronics Technology', 'Food and Services Management', 'Food and Service Management', 'Garments, Fashion, and Design', 'Garments, Fashion and Design', 'Mechanical Technology', 'Welding and Fabrication Technology'].map((major) => `Bachelor of Technical-Vocational Teacher Education — Major in ${major}`),
    ...['Home Economics', 'Industrial Arts', 'Information Communication Technology'].map((major) => `Bachelor of Technology and Livelihood Education — Major in ${major}`),
  ],
  'College of Physical Education and Sports': [
    'Bachelor of Physical Education (BPED)',
    'Bachelor of Science in Exercise and Sports Sciences — Major in Fitness and Sports Coaching',
    'Bachelor of Science in Exercise and Sports Sciences — Major in Fitness and Sports Management',
  ],
  'College of Maritime Education': ['Bachelor of Science in Marine Engineering'],
  'College of Information and Computing Sciences': [
    'Bachelor of Science in Information Technology',
    'Bachelor of Science in Information Systems',
  ],
  'College of Engineering and Technology': [
    'Bachelor of Science in Civil Engineering',
    ...['Apparel and Fashion Technology', 'Architectural Drafting Technology', 'Automotive Technology', 'Civil Technology', 'Computer Technology', 'Culinary Technology', 'Electrical Technology', 'Electronics Technology', 'Heating, Ventilation, Air Conditioning, and Refrigeration Technology', 'Mechanical Technology', 'Mechatronics Technology', 'Power Plant Technology'].map((major) => `Bachelor in Industrial Technology — Major in ${major}`),
  ],
  'College of Arts, Humanities, and Social Sciences': [
    'Bachelor of Science in Development Communication',
    'Bachelor of Arts in Filipino',
    'Bachelor in Fine Arts — Major in Industrial Design',
  ],
  'School of Business Administration': [
    'Bachelor of Science in Entrepreneurship',
    'Bachelor of Science in Hospitality Management',
  ],
  'Institute of Technical Education': [
    ...['Automotive Technology', 'Electronics Technology', 'Electrical Technology', 'Food Technology', 'Garments and Textiles Technology', 'Refrigeration and Air-Conditioning Technology'].map((major) => `2-Year Associate in Industrial Technology — Major in ${major}`),
    '2-Year Trade Technical Education — Major in Architectural Drafting Technology',
    ...['Automotive Engineering Technology', 'Civil Engineering Technology', 'Electrical Engineering Technology', 'Hospitality Management Technology', 'Electronics and Communication Technology', 'Food Production and Services Management Technology', 'Garments, Fashion and Design Technology', 'Information Technology', 'Mechanical Engineering Technology'].map((major) => `3-Year Diploma of Technology — Major in ${major}`),
    '3-Year Trade Industrial Technical Education — Major in Welding and Fabrication Technology',
  ],
};

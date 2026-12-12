-- Replace generated demo examinee labels with clearly fictional Filipino sample names.
WITH name_pool AS (
    SELECT
        ARRAY[
            'Christine', 'Maria', 'Jose', 'Juan', 'Ana', 'Miguel', 'Angela', 'Carlo',
            'Andrea', 'Mark', 'Catherine', 'John', 'Mary', 'Roberto', 'Josephine',
            'Antonio', 'Lourdes', 'Emmanuel', 'Maricel', 'Daniel', 'Kristine', 'Ramon',
            'Teresa', 'Alejandro', 'Rose', 'Gabriel', 'Patricia', 'Francis', 'Liza',
            'Benjamin', 'Cecilia', 'Rafael', 'Cristina', 'Paolo', 'Grace', 'Eduardo',
            'Nina', 'Dominic', 'Janine', 'Noel', 'Arlene', 'Ferdinand', 'Joshua',
            'Stephanie', 'Rochelle', 'Anthony', 'Mikaela', 'Renato', 'Camille', 'Mark'
        ]::text[] AS given_names,
        ARRAY[
            'Laurente', 'Dela Cruz', 'Santos', 'Reyes', 'Garcia', 'Mendoza', 'Bautista',
            'Ramos', 'Flores', 'Gonzales', 'Aquino', 'Castro', 'Villanueva', 'Fernandez',
            'Cruz', 'Lopez', 'Mercado', 'Navarro', 'Perez', 'Morales', 'Santiago',
            'Tan', 'Rivera', 'Torres', 'Valdez', 'Manalo', 'Padilla', 'Salazar',
            'Domingo', 'Rosales', 'Pascual', 'Delos Reyes', 'Abad', 'Alcantara',
            'Bernardo', 'Cabrera', 'Dizon', 'Estrada', 'Francisco', 'Luna'
        ]::text[] AS surnames
), ranked_samples AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY student_number, id)::integer AS sample_number
    FROM board_exam_records
    WHERE student_name LIKE 'Demo Examinee %'
)
UPDATE board_exam_records AS record
SET student_name = pool.given_names[((samples.sample_number - 1) % cardinality(pool.given_names)) + 1]
    || ' ' || pool.surnames[((((samples.sample_number - 1) / cardinality(pool.given_names))::integer) % cardinality(pool.surnames)) + 1]
FROM ranked_samples AS samples
CROSS JOIN name_pool AS pool
WHERE record.id = samples.id;

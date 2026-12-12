-- Replace generated placeholder labels with Filipino-style sample names.
-- These remain demo faculty records identified by their SAMPLE-/DEMO- numbers.
WITH name_pool AS (
    SELECT
        ARRAY[
            'Maria', 'Jose', 'Juan', 'Ana', 'Miguel', 'Angela', 'Carlo', 'Andrea',
            'Mark', 'Catherine', 'John', 'Mary', 'Roberto', 'Josephine', 'Antonio',
            'Lourdes', 'Emmanuel', 'Maricel', 'Daniel', 'Kristine', 'Ramon', 'Teresa',
            'Alejandro', 'Rose', 'Gabriel', 'Patricia', 'Francis', 'Liza', 'Benjamin',
            'Cecilia', 'Rafael', 'Cristina', 'Paolo', 'Grace', 'Eduardo', 'Nina',
            'Dominic', 'Janine', 'Noel', 'Arlene', 'Ferdinand'
        ]::text[] AS given_names,
        ARRAY[
            'Dela Cruz', 'Santos', 'Reyes', 'Garcia', 'Mendoza', 'Bautista', 'Ramos',
            'Flores', 'Gonzales', 'Aquino', 'Castro', 'Villanueva', 'Fernandez',
            'Cruz', 'Lopez', 'Mercado', 'Navarro', 'Perez', 'Morales', 'Santiago'
        ]::text[] AS surnames
), ranked_samples AS (
    SELECT
        id,
        ROW_NUMBER() OVER (
            ORDER BY CASE WHEN employee_no LIKE 'DEMO-F-%' THEN 0 ELSE 1 END, employee_no, id
        )::integer AS sample_number
    FROM faculty
    WHERE (employee_no LIKE 'SAMPLE-F-%' OR employee_no ~ '^DEMO-F-20(0[0-9]|1[0-9]|2[0-6])$')
      AND (full_name LIKE 'Sample Faculty %' OR full_name LIKE 'Demo Faculty %')
)
UPDATE faculty AS f
SET full_name = pool.given_names[((samples.sample_number - 1) % cardinality(pool.given_names)) + 1]
    || ' ' || pool.surnames[((samples.sample_number - 1) / cardinality(pool.given_names)) + 1]
FROM ranked_samples AS samples
CROSS JOIN name_pool AS pool
WHERE f.id = samples.id;

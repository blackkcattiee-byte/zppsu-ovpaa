ALTER TABLE faculty_qualifications
    ADD COLUMN IF NOT EXISTS graduation_date DATE;

-- Give synthetic demonstration qualifications illustrative dates only.
-- Existing real records keep their recorded completion year without an invented day.
UPDATE faculty_qualifications
SET graduation_date = make_date(year_completed, 6, 30)
WHERE institution = 'ZPPSU Demo Records'
  AND graduation_date IS NULL
  AND year_completed IS NOT NULL;

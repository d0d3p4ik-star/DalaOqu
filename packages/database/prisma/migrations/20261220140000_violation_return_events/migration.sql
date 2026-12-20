-- "Returned" events: the student came back to the exam (logged, not counted as violations).
ALTER TYPE "ViolationType" ADD VALUE IF NOT EXISTS 'TAB_RETURNED';
ALTER TYPE "ViolationType" ADD VALUE IF NOT EXISTS 'WINDOW_RETURNED';
ALTER TYPE "ViolationType" ADD VALUE IF NOT EXISTS 'FULLSCREEN_RETURNED';

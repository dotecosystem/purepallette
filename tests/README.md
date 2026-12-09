# Tests
These run locally and never touch a live Supabase/Cloudflare project.
- `bash tests/db-tests.sh`  (needs PostgreSQL 16; creates a throw-away database `pptest`)
- `node tests/function-tests.mjs`
- `python3 tests/e2e.py`  (needs `pip install playwright` + Chromium)
`RESULTS.txt` is the saved output of the last run.

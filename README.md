# BUZZR BEATER

An NBA trivia party game. Share a room code and name an answer before the ball blows.

- `docs/` is the website, served by GitHub Pages.
- `supabase/schema.sql` is the online backend (rooms, turns, scores). Visitors can only call its `bb_*` functions.
- `game/` is the game itself. Edit here, then run `python3 tools/build.py` to rebuild `docs/`.

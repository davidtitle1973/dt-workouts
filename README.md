# DT Workouts

A personal iPhone web app (PWA) that coaches home workouts: two 15-minute sessions each weekday and one 30-minute session on Saturday and Sunday. It balances knee rehab (ligament and meniscus injuries managed without surgery) with full-body strength and conditioning.

Equipment: 5/10/20 lb dumbbells, resistance bands, a small stationary bike, a mat and a foam roller.

## How it works

- **Weekly schedule** (`js/program.js` → `WEEK`): weekdays have strength-leaning mornings (Strength A/B, Upper & Core, Knee Control, Full-Body Circuit) and evenings that alternate standing cardio + rehab, cardio + core, and mobility/rehab. There's no bike on weekdays. Weekends have one 30-minute session: Saturday is a bike warm-up, a strength circuit and bike intervals; Sunday is a longer ride plus foam roller and rehab.
- **Exact length** (15:00 weekdays, 30:00 weekends): each session is generated from a template. Circuits fill rounds until time runs out, and the cool-down absorbs whatever is left.
- **4 phases**: Foundation → Build → Strengthen & Stabilize → Resilience. You advance on criteria (`CRITERIA`): days in phase, knee pain average, 30-s sit-to-stand, right-leg balance, range of motion, giving-way episodes, and in phase 3, step-down control and comfort moving side to side.
- **Progressive overload**: work time and density rise over weeks 1–3 of each 4-week block, and week 4 is lighter. Exercises rotate every 2 weeks, and dumbbell and band levels change with your post-workout ratings.
- **Knee safety**: there is no kneeling anywhere. A "Worse" answer to the morning question, knee pain of 5/10 or more, or the manual toggle switches to easy-knee days. Those pick from the previous phase and drop anything with real knee load.
- **Audio**: spoken cues use speech synthesis and beeps use Web Audio. `navigator.audioSession.type = 'ambient'` (iOS 16.4+) lets cues play over a podcast. The screen stays awake during a workout.
- **Data** stays on the device in `localStorage`. Settings has export/import for backups.

## Files

| File | Purpose |
|---|---|
| `js/exercises.js` | Exercise library: coaching text, phases, knee-load rating, load ladder and illustration poses |
| `js/figure.js` | Stick-figure renderer and animator (poses with inverse kinematics) |
| `js/program.js` | Phases, weekly plan, templates, the 15-minute timeline builder, progression rules |
| `js/player.js` | Full-screen guided player |
| `js/app.js` | Screens: Today, Progress, Exercises, Settings, check-in, post-workout log |
| `js/audio.js`, `js/chart.js`, `js/store.js` | Audio cues, charts, storage |
| `sw.js` | Offline cache. **Bump `VERSION` after changing any file** so the phone picks up updates |
| `dev/sheet.html` | Dev-only contact sheet of every pose |

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765.

## Install on iPhone

Host the folder on any HTTPS static host (for example GitHub Pages). Open it in **Safari**, then Share → **Add to Home Screen**. Launch it from the home-screen icon: it then runs full screen and works offline.

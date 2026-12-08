# Requirements Document

## Introduction

This spec covers the remaining work of the "Story captions + Auto edit" build in Vaarthai Studio (workspace `/home/srimathi/Desktop/bc`). Phases 1–3 (fonts, stacked captions, Story preset) are done per PROGRESS.md Round 23 (measured Story widths 84.4 / 78.7 / 30.0 %). Phase 4 (script format and timing) is partial: `CaptionsPanel.tsx` handles "##" section markers, "Estimate from audio" calls `backend/routers/timing.py` → `services/speech_timing.py`, and a fine-tune step exists. Typecheck is clean, and 79 frontend and 36 backend tests pass.

Remaining scope:
- Phase 4: finish and verify script format and timing.
- Phase 5: Auto edit (zero input): Home wizard, automatic decisions, checks, recipes, Brand kit, markers, result and summary panel.
- Phase 6: audio finishing at export (two-pass loudness normalisation, ducking, optional voice cleanup).
- Phase 7: small tests, only for related behaviour.
- Phase 8: final check and short report.

The Auto edit never cuts the audio or the main video track. All motion is eased; there are no instant zoom jumps.

## Glossary

- **App**: Vaarthai Studio, the whole editor (React frontend in `frontend/`, FastAPI backend in `backend/`, shared TypeScript in `shared/`, Node renderer in `render/`).
- **Home_Screen**: the App's start screen, where projects are opened and created.
- **Captions_Panel**: the left-panel caption import UI in `frontend/src/components/CaptionsPanel.tsx` (Paste text / Upload file, timing choice, Caption list tab).
- **Script**: plain text pasted or uploaded (.txt) as captions. Each non-empty line is one caption; " / " or "|" inside a line is a line break inside the caption; a line starting with "##" is a Section_Marker and not a caption.
- **Section_Marker**: a "##" line in a Script. The text after "##" is the section name.
- **Marker**: a named timeline marker stored in `project.markers`. Markers come from Section_Markers or from the M key.
- **Video_End**: the end time of the main video in the project.
- **Timing_Estimator**: the backend endpoint `POST /api/timing/estimate` (`backend/routers/timing.py`) plus `backend/services/speech_timing.py`. Estimates caption start and end times from the audio.
- **Adaptive_Threshold**: the silence threshold of the Timing_Estimator: noise = max(-35 dB, mean_volume − 3 dB), with mean_volume from FFmpeg volumedetect, and a minimum silence of 0.12 s for FFmpeg silencedetect.
- **Speech_Segment**: a time range between two detected silences (or between a silence and the start or end of the audio).
- **Speech_Time**: the sum of the lengths of all Speech_Segments.
- **Caption_Weight**: the count of Latin and Tamil letters in a caption, plus a fixed extra pause weight when the caption ends with ".", "?" or "!".
- **Shift_Slider**: the "Shift all captions" control, range -1.0 s to +1.0 s in 0.05 s steps.
- **Fine_Tune**: "Fine-tune a range with Tap to sync": re-timing the selected captions with Tap to sync.
- **Undo_Stack**: the App's project history; one undo step reverts one recorded action.
- **Auto_Edit_Wizard**: the "Auto edit" wizard on the Home_Screen: upload a video, paste or upload captions, one "Create" button, and a collapsed "More options" section.
- **Auto_Edit**: the process that the "Create" button runs; it builds the project from the video, the captions, the selected Recipe and the Brand_Kit.
- **Progress_List**: the list in the Auto_Edit_Wizard that ticks each Auto_Edit step as it finishes and collects warnings.
- **Section**: a time range of the video between two section boundaries, used by motion, transitions, stock b-roll and section cards.
- **Candidate_Boundary**: a caption end where the caption ends with ".", "?" or "!", or where a silence of at least 0.4 s follows the caption.
- **Story_Preset**: the Story caption preset from Phases 1–3 (`presets/story-captions.json`), including the line-split rule and emphasis rule (`presets/stopwords.txt`).
- **Face_Zone**: a per-project rectangle that marks the speaker's face. Default: centred horizontally, 60% of the frame width, from 25% to 65% of the frame height. The user can drag the Face_Zone.
- **Safe_Zone_Top**: the top safe zone of the frame used by captions and the end card.
- **Recipe**: a JSON description of which Auto_Edit steps run and with which parameters. Built-in Recipes are JSON files in the top-level `recipes/` folder.
- **User_Recipe**: a Recipe saved by the user, stored in app storage.
- **Brand_Kit**: user brand settings in Settings: accent colour, caption fonts, channel handle, end-card text, disclaimer text with an on/off switch, default music track and volume, stopword list.
- **Hook_Card**: the title card shown from 0 s to 2.5 s with the hook title.
- **End_Card**: the card shown in the last 4 s of the video in the Safe_Zone_Top with the call-to-action text and, when on, the disclaimer text.
- **Auto_Edit_Checks**: the clickable warnings produced by the Auto_Edit (listed in Requirement 9).
- **Auto_Edit_Result**: all project changes made by one Auto_Edit run.
- **Summary_Panel**: the panel in the editor after an Auto_Edit that lists what was done, what was skipped, the detected Sections and the warnings.
- **Stock_Search**: the existing Pexels/Pixabay search in `backend/routers/storytelling.py`, using the user's own API keys.
- **Background_Removal**: the existing rembg cut-out in `backend/services/anim.py` and `/api/media/{id}/cutout`, including its edge check.
- **Audio_Mixer**: the export audio filter graph in `backend/services/ffmpeg_service.py` (`render_export` and `render_composite`).
- **Loudness_Normaliser**: the "Normalise loudness" export stage: two-pass FFmpeg loudnorm with I = -14 LUFS, TP = -1 dBTP, LRA = 11.
- **Ducker**: the "Duck under voice" music stage: lowers music by 12 dB while the voice is above a threshold, with 0.2 s attack and 0.4 s release.
- **Voice_Cleanup**: the optional light voice cleanup: high-pass filter at 80 Hz plus gentle FFmpeg afftdn.
- **Export_Dialog**: `frontend/src/components/ExportDialog.tsx`.
- **Story_Phrase**: the test phrase "you don't need a huge / INVESTMENT TO START A / Business" on background colour #93A491 at 1080x1920.
- **Deepavali_Copy**: a copy of the existing Deepavali project, used for the Phase 8 check.
- **Sample_Script**: a 12-line sample Script used in Phase 8 when the Deepavali project caption lines are not available.
- **PROGRESS_Log**: `/home/srimathi/Desktop/bc/PROGRESS.md`.

## Requirements

### Requirement 1: Script format (Phase 4)

**User Story:** As a creator, I want to paste or upload my script with section headings, so that captions and sections are created in one step.

#### Acceptance Criteria

1. THE Captions_Panel SHALL accept captions by Paste and by Upload of .txt, .srt and .vtt files.
2. WHEN the user imports a Script, THE Captions_Panel SHALL create one caption for each non-empty line that does not start with "##".
3. WHEN a Script line contains " / " or "|", THE Captions_Panel SHALL store each part as a separate line inside the same caption.
4. WHEN a Script line starts with "##", THE Captions_Panel SHALL create a Marker named with the trimmed text after "##" at the start time of the next caption.
5. WHEN the user imports a .srt or .vtt file, THE Captions_Panel SHALL keep the cue times from the file.

### Requirement 2: Timing for plain text and Estimate from audio (Phase 4)

**User Story:** As a creator, I want caption timing estimated from my voice, so that I only need to check and fine-tune instead of tapping every line.

#### Acceptance Criteria

1. WHEN the user imports a Script without times, THE Captions_Panel SHALL offer the timing options "Estimate from audio", "Tap to sync" and "Spread evenly", with "Estimate from audio" selected by default.
2. WHEN "Estimate from audio" runs, THE Timing_Estimator SHALL detect silences with FFmpeg silencedetect using the Adaptive_Threshold.
3. WHEN "Estimate from audio" runs, THE Timing_Estimator SHALL build the Speech_Segments from the gaps between detected silences.
4. THE Timing_Estimator SHALL give each caption a share of the Speech_Time proportional to the caption's Caption_Weight.
5. THE Timing_Estimator SHALL lay the captions in order over the Speech_Segments, so that silence time adds no weight to any caption.
6. THE Timing_Estimator SHALL set each caption start equal to the end of the previous caption, so that the captions have no gaps and no overlaps.
7. THE Timing_Estimator SHALL clamp every estimated time to the range 0 to Video_End.
8. WHEN estimated timing is applied, THE Captions_Panel SHALL show the note "Timing is estimated, check it".

### Requirement 3: Shift slider and fine-tune (Phase 4)

**User Story:** As a creator, I want to shift all captions and fine-tune a range by tapping, so that I can fix estimated timing quickly.

#### Acceptance Criteria

1. WHEN estimated timing is applied, THE Captions_Panel SHALL show the Shift_Slider with the range -1.0 s to +1.0 s in steps of 0.05 s.
2. WHEN the user moves the Shift_Slider, THE Captions_Panel SHALL move every caption start and end by the slider offset, clamped to the range 0 to Video_End.
3. WHEN the user selects a range of captions and chooses "Fine-tune a range with Tap to sync", THE Captions_Panel SHALL re-time only the selected captions with Tap to sync.

### Requirement 4: Replacing existing captions and clamping (Phase 4)

**User Story:** As a creator, I want imports and edits to stay inside the video and undo cleanly, so that I never get broken or invisible captions.

#### Acceptance Criteria

1. WHEN the project already has captions and the user pastes, uploads or imports captions, THE Captions_Panel SHALL show the prompt "Replace existing captions?" with exactly two choices, Replace (default) and Cancel.
2. WHEN the user chooses Replace, THE Captions_Panel SHALL replace the existing captions and record the replacement as one Undo_Stack step.
3. WHEN the user chooses Cancel, THE Captions_Panel SHALL leave the project unchanged.
4. THE App SHALL clamp every caption start and end time to the range 0 to Video_End.
5. WHILE the playhead is at or past the Video_End, THE Captions_Panel SHALL disable "Add caption at playhead" and show the tooltip "Move the playhead inside the video".
6. WHEN the user adds a caption at the playhead, THE App SHALL keep the project length unchanged.

### Requirement 5: Auto edit wizard on Home (Phase 5)

**User Story:** As a creator, I want to create a finished first edit from my video and captions with one button, so that I need zero further input.

#### Acceptance Criteria

1. THE Home_Screen SHALL offer the Auto_Edit_Wizard under the name "Auto edit".
2. THE Auto_Edit_Wizard SHALL ask for two inputs in order: 1) upload the video, 2) paste or upload the captions.
3. THE Auto_Edit_Wizard SHALL offer one "Create" button that starts the Auto_Edit.
4. THE Auto_Edit_Wizard SHALL show a "More options" section that is collapsed by default.
5. THE "More options" section SHALL hold: recipe (default "Story reel"), keywords, hook title, call-to-action text, cut-out background for the first and last 6 s (default off), stock b-roll (default off, needs a stock key) and music bed (default on).
6. WHILE the Auto_Edit runs, THE Progress_List SHALL tick each step when the step finishes and collect the warnings of each step.
7. IF an Auto_Edit step fails, THEN THE Auto_Edit SHALL skip the failed step, add a warning to the Progress_List and run the remaining steps.
8. WHEN the Auto_Edit finishes, THE App SHALL open the editor on the Auto_Edit_Result.

### Requirement 6: Automatic decisions: timing, sections, captions (Phase 5)

**User Story:** As a creator, I want the Auto edit to time my captions and split my video into sections, so that the edit follows my script.

#### Acceptance Criteria

1. IF the captions have no times, THEN THE Auto_Edit SHALL time the captions with "Estimate from audio" and mark the timing as "estimated".
2. WHERE the Script contains "##" lines, THE Auto_Edit SHALL use the Section_Markers as the section boundaries.
3. WHERE the Script contains no "##" lines, THE Auto_Edit SHALL detect Sections with a target length of 8 s to 14 s and a minimum length of 6 s.
4. WHILE detecting Sections, THE Auto_Edit SHALL use only Candidate_Boundaries as section boundaries.
5. WHILE detecting Sections, THE Auto_Edit SHALL choose, in each 8 s to 14 s window after the previous boundary, the Candidate_Boundary followed by the longest silence.
6. THE Auto_Edit SHALL split each caption into lines with the Story_Preset.

### Requirement 7: Automatic decisions: motion, transitions, face zone (Phase 5)

**User Story:** As a creator, I want smooth camera motion and soft transitions that never cover my face, so that the edit looks professional.

#### Acceptance Criteria

1. THE Auto_Edit SHALL add a slow continuous eased push-in on the speaker from 100% to 108% scale across each Section.
2. WHEN a Section starts, THE Auto_Edit SHALL add a 0.6 s eased reframe on the speaker.
3. THE Auto_Edit SHALL create every scale and position change of the speaker as an eased transition, with no instant zoom jumps.
4. THE Auto_Edit SHALL keep the audio and the main video track uncut.
5. WHEN a section boundary occurs, THE Auto_Edit SHALL add a 0.3 s blur-out on the speaker before the boundary and a 0.3 s blur-in on the speaker after the boundary.
6. WHEN the first section boundary occurs, THE Auto_Edit SHALL add one soft light flash.
7. THE App SHALL store one Face_Zone per project, created with the default rectangle and draggable by the user.
8. THE Auto_Edit SHALL place every text item outside the Face_Zone.

### Requirement 8: Automatic decisions: audio and optional steps (Phase 5)

**User Story:** As a creator, I want music, a cut-out background, b-roll, a hook and a call to action added for me when I ask for them, so that the reel is complete.

#### Acceptance Criteria

1. WHERE the music bed is on and the Brand_Kit has a default music track, THE Auto_Edit SHALL add the Brand_Kit music track at a volume of 6% to 8% with the Ducker on.
2. IF the music bed is on and the Brand_Kit has no default music track, THEN THE Auto_Edit SHALL skip the music bed with a warning.
3. THE Auto_Edit SHALL set the voice level to about -16 LUFS before export normalisation.
4. WHERE the cut-out background option is on, THE Auto_Edit SHALL apply Background_Removal to the first 6 s and the last 6 s of the video only, over a soft tinted gradient.
5. IF the Background_Removal model is missing or the Background_Removal edge check fails, THEN THE Auto_Edit SHALL skip the cut-out background with a warning naming the cause.
6. WHERE stock b-roll is on, THE Auto_Edit SHALL take the best candidate English word of each Section and search Stock_Search with that word.
7. WHEN Stock_Search returns a result for a Section word, THE Auto_Edit SHALL add one 2.5 s overlay at 80% size with 0.2 s fade-in and 0.2 s fade-out in that Section.
8. IF Stock_Search returns no result for a Section word, THEN THE Auto_Edit SHALL skip that word and continue with the next Section.
9. IF stock b-roll is on and no stock key is set, THEN THE Auto_Edit SHALL skip the whole stock b-roll step with a warning.
10. WHERE a hook title is provided, THE Auto_Edit SHALL add the Hook_Card from 0 s to 2.5 s.
11. WHERE call-to-action text is provided, THE Auto_Edit SHALL add the End_Card in the last 4 s of the video in the Safe_Zone_Top.
12. WHERE call-to-action text is provided and the Brand_Kit disclaimer is on, THE Auto_Edit SHALL show the Brand_Kit disclaimer text on the End_Card.

### Requirement 9: Checks (Phase 5)

**User Story:** As a creator, I want the Auto edit to warn me about problems, so that I can fix them with one click.

#### Acceptance Criteria

1. WHEN the Auto_Edit finishes, THE Auto_Edit SHALL produce an Auto_Edit_Check for each of these conditions that is true: caption sizes differ, a text item is inside the Face_Zone, a caption is past the Video_End, timing is only estimated, fewer than 3 Sections were detected.
2. WHEN the user clicks an Auto_Edit_Check, THE App SHALL select the affected item or move the playhead to the affected time.

### Requirement 10: Recipes and Brand kit (Phase 5)

**User Story:** As a creator, I want named recipes and a Brand kit, so that every auto edit uses my style.

#### Acceptance Criteria

1. THE App SHALL load built-in Recipes from JSON files in the top-level `recipes/` folder.
2. THE App SHALL store User_Recipes in app storage.
3. THE App SHALL provide the built-in Recipe "Story reel", which runs every step in Requirements 6 to 9.
4. THE App SHALL provide the built-in Recipe "Talking head tips", which runs the "Story reel" steps plus a section card with a large number for each Section.
5. WHERE the Script contains "##" lines and the Recipe is "Talking head tips", THE Auto_Edit SHALL show the Section_Marker name as the title on each section card.
6. THE App SHALL provide the built-in Recipe "Clean captions only", which applies one caption style with a fixed size, 2 lines and the keyword colour, and runs no other step.
7. THE App SHALL let the user set the Brand_Kit in Settings with these fields: accent colour, caption fonts, channel handle, end-card text, disclaimer text on or off, default music track and volume, stopword list.
8. WHEN the Auto_Edit runs, THE Auto_Edit SHALL use the Brand_Kit values for the matching Auto_Edit settings.

### Requirement 11: Markers (Phase 5)

**User Story:** As a creator, I want to add and edit named markers, so that I can mark key moments.

#### Acceptance Criteria

1. WHEN the user presses M while focus is not in a text field, THE App SHALL add a named Marker at the playhead.
2. THE App SHALL let the user rename, drag and delete a Marker.
3. WHEN the user adds, renames, drags or deletes a Marker, THE App SHALL record the change as one Undo_Stack step.

### Requirement 12: Result and summary panel (Phase 5)

**User Story:** As a creator, I want the auto edit to be normal editable items that I can undo or redo in one step, so that I stay in control.

#### Acceptance Criteria

1. THE Auto_Edit SHALL create the Auto_Edit_Result as normal editable timeline items.
2. WHEN the Auto_Edit finishes, THE App SHALL record the whole Auto_Edit_Result as one Undo_Stack step.
3. WHEN the user chooses "Run again", THE Auto_Edit SHALL remove the previous Auto_Edit_Result and create a new one, so that results never stack.
4. WHEN the Auto_Edit finishes, THE Summary_Panel SHALL list what was done, what was skipped, the detected Sections and the warnings.
5. WHEN the user drags a Section boundary in the Summary_Panel, THE App SHALL move that section boundary to the new time.
6. WHEN the user clicks a warning in the Summary_Panel, THE App SHALL select the affected item or move the playhead to the affected time.

### Requirement 13: Audio finishing at export (Phase 6)

**User Story:** As a creator, I want exports at a standard loudness with music under my voice, so that my reels sound right on social platforms.

#### Acceptance Criteria

1. THE Export_Dialog SHALL offer the option "Normalise loudness", on by default.
2. WHERE "Normalise loudness" is on, THE Loudness_Normaliser SHALL measure the mixed audio in a first loudnorm pass and apply the measured values in a second loudnorm pass with I = -14 LUFS, TP = -1 dBTP, LRA = 11.
3. WHEN an export with "Normalise loudness" finishes, THE Export_Dialog SHALL show the measured loudness values before and after normalisation in the export result.
4. THE App SHALL offer the music option "Duck under voice".
5. WHERE "Duck under voice" is on, THE Ducker SHALL lower the music by 12 dB while the voice is above the threshold, with 0.2 s attack and 0.4 s release, in the export.
6. WHERE "Duck under voice" is on, THE App SHALL apply an approximate ducking of the music in the preview.
7. THE Export_Dialog SHALL offer a light voice cleanup toggle, off by default.
8. WHERE the voice cleanup toggle is on, THE Voice_Cleanup SHALL apply a high-pass filter at 80 Hz and a gentle afftdn to the voice.

### Requirement 14: Tests (Phase 7)

**User Story:** As the maintainer, I want small tests for related behaviour only, so that later changes do not break the feature.

#### Acceptance Criteria

1. THE App SHALL include font tests that check: the three line fonts can be set independently, both Story looks render, and system fonts are listed only when present.
2. THE App SHALL include renderer tests that check: three lines at their own positions, a blurred shadow, export output matching preview for a stacked caption, and measured line widths within 5% of 85%, 79% and 30% of the frame width for the Story_Phrase.
3. THE App SHALL include behaviour tests that check: one-by-one timing, instant replace, and the number pop only for captions that contain digits.
4. THE App SHALL include auto-stack tests that check: at most 22 characters per line, a tail line of a single word is allowed, and emphasis scoring with the stopword list.
5. THE App SHALL include script and timing tests that check: "##" parsing, SRT, VTT and plain text import, the Shift_Slider, Replace as one undo step, and "Add caption at playhead" blocked at the Video_End.
6. THE App SHALL include a Timing_Estimator test on synthetic audio built with FFmpeg (tone bursts with known gaps and known caption boundaries) that checks every estimated boundary is within 0.3 s of the known boundary.
7. THE App SHALL include Auto_Edit tests that check: the expected items for a sample Script, a failed step does not stop the rest, one undo reverts everything, running twice does not duplicate items, and every text item stays outside the Face_Zone.
8. THE App SHALL include export audio tests that check: a sample export measures -14 ± 1 LUFS integrated with true peak at most -1 dBTP with FFmpeg ebur128, and the music level drops while the voice is present.

### Requirement 15: Final check and report (Phase 8)

**User Story:** As the user, I want a verified end-to-end result and a short report, so that I know what works and what was skipped.

#### Acceptance Criteria

1. WHILE Phase 8 runs, THE maintainer SHALL take at most 6 browser screenshots, each at 1366x768.
2. WHEN Phase 8 runs, THE maintainer SHALL render `docs/style-review/story-stack.png` (Story) and `docs/style-review/story-stack-3-families.png` (Story 3 families) for the Story_Phrase.
3. WHEN the style-review images are rendered, THE maintainer SHALL report the width of each line as a percentage of the frame width.
4. WHEN Phase 8 runs, THE maintainer SHALL run the Auto_Edit on the Deepavali_Copy with its caption lines, or with the Sample_Script when those caption lines are not available.
5. WHEN the Phase 8 Auto_Edit finishes, THE maintainer SHALL check that: Story captions are at the top, lines appear one at a time, nothing is over the face, push-ins are smooth with no instant jumps, and one Undo reverts everything.
6. WHEN the Phase 8 checks finish, THE maintainer SHALL export the result at 1080p and measure the loudness with FFmpeg ebur128.
7. THE final report SHALL be short and list, per phase, what was built and what was skipped.
8. THE final report SHALL state the measured line widths, the measured LUFS and true peak, the detected Sections and the warnings.
9. THE final report SHALL give the paths of `docs/style-review/story-stack.png`, `docs/style-review/story-stack-3-families.png` and the exported video, plus the exact `cp` command to copy the three files to `~/Downloads`.
10. THE final report SHALL list anything that could not be done and why.

### Requirement 16: Working rules

**User Story:** As the user, I want the build to follow my working rules, so that my repo and log stay clean.

#### Acceptance Criteria

1. THE maintainer SHALL make changes without running git commands.
2. WHEN a phase is complete, THE maintainer SHALL append at most 3 lines for that phase to the PROGRESS_Log.
3. THE App SHALL add ducking, loudness normalisation, and Voice_Cleanup inside `backend/services/ffmpeg_service.py`.
4. THE App SHALL reuse Stock_Search from `backend/routers/storytelling.py` and Background_Removal from `backend/services/anim.py` without adding new AI models.
5. THE App SHALL ship without bundled music files.

## Accepted decisions

- Background_Removal uses the rembg u2net model, which conflicts with the spec's "no AI models" rule. It is accepted as a pre-existing optional feature: off by default, and skipped with a warning when the model is missing or the edge check fails.
- Stock_Search uses only the user's own Pexels/Pixabay keys. No keys are on the build machine, so the Phase 8 run is expected to skip stock b-roll with a warning.
- The Ducker is a gain envelope built from voice activity (Adaptive_Threshold speech segments) and applied with FFmpeg `volume` with `eval=frame`, not `sidechaincompress`. This gives a fixed 12 dB drop with 0.2 s attack and 0.4 s release, and the preview uses the same envelope.
- No music is bundled, so the music bed is skipped with a warning when the Brand_Kit has no default track. In that case ducking is checked by the Phase 7 export audio test only.

# dsh-cc-studio · CCv3 Character Card Studio

[![npm version](https://img.shields.io/npm/v/@xia-sc/dsh-cc-studio?color=%237c5cff)](https://www.npmjs.com/package/@xia-sc/dsh-cc-studio)

> From a one-line idea to a `chara_card_v3` you can import into SillyTavern / Risu. Built for "I have the idea, the world is thin".

A DSH (DeepSeek Harness) plugin: a capsule above the composer opens a fullscreen studio where the `CC Mode` preset drives 33 LLM Tools to **confirm first, then write** (name, gender and other basic facts are checked before writing; missing items are asked one at a time through DSH's `ask_user_question` card with concrete suggested options first and free text also accepted; a missing item is set only when you explicitly delegate that item) and finish with `JSON / PNG / CHARX` export — or a **one-click push into a local SillyTavern**.

| Item | Value |
| --- | --- |
| Package / version | `@xia-sc/dsh-cc-studio` `0.41.1` |
| Compatibility | DSH `^0.3.0-rc.1` (`engines.dsh`, incl. Desktop), Node `>=22`, **zero runtime dependencies**; see [Compatibility & permissions](#compatibility--permissions) |
| Storage | `<DSH_HOME>/cc-library/` (cards), `cc-drafts/` (session drafts + creation lock + backups), `cc-groups/` (relationship groups), `cc-books/` (group shared lorebook); `DSH_HOME` defaults to `~/.dsh` |
| Docs | This file; read [AGENTS.md](./AGENTS.md) before changing code; history in [CHANGELOG.md](./CHANGELOG.md) |

## Install

Paste the following to your agent (inside DSH, Claude Code, or Codex):

```text
Task: install the @xia-sc/dsh-cc-studio plugin for DSH.
1. Find the profile name (directory under ~/.dsh/profiles/; Desktop usually "desktop", CLI web usually "web").
2. Install: dsh plugin --profile <profile> add @xia-sc/dsh-cc-studio
   If dsh is not on PATH: Desktop ships a CLI at <install dir>/resources/runtime/cli/bin/dsh.
3. Verify the composition (read-only): dsh --profile <profile> --dump-config
   Expect `id: dsh-cc-studio` (host row) and `id: preset-cc` (CC preset row) under `# == @xia-sc/dsh-cc-studio`.
4. Restart: CLI restarts `dsh web`; Desktop quit and reopen the app.
5. Do not copy presets into ~/.dsh/.agent-presets/ (not read), do not hand-edit the profile package.json, do not reinstall repeatedly.
Permissions: the plugin writes <DSH_HOME>/cc-drafts/ and cc-library/; when an agent runs this inside DSH it needs danger-full-access.
```

Manual install / update:

```bash
dsh plugin --profile web add @xia-sc/dsh-cc-studio          # install / update
dsh plugin --profile web add @xia-sc/dsh-cc-studio@0.17.0   # pin a version
dsh plugin --profile web add github:xia-sc/dsh-cc-studio#v0.17.0  # from a GitHub tag
dsh plugin --profile web remove @xia-sc/dsh-cc-studio        # uninstall
```

`CC Mode` is delivered by the bundled declaration layer `presets/cc.patch.yml`; the plugin never writes preset files into the user directory. Uninstalling does **not** delete `cc-library/` or `cc-drafts/`.

## FAQ

| Symptom | Fix |
| --- | --- |
| After restart the browser shows `Failed to load plugins` / `4 entry did not activate` | You reinstalled under a new package name but the profile still has the old identity. Check that the directory name under `node_modules/` equals `package.json`'s `name`; reinstall by the new name → restart → hard refresh |
| Code changes have no effect | `lib/client.js` → reload the page; `lib/index.js` / presets → restart dsh. The `build` field in any tool reply is the only reliable signal |
| Clicking "Load" while the LLM writes does nothing and the studio is read-only | Draft lock: the LLM holds it. Ask it to call `cc_release_draft`, wait for the 30-minute idle expiry, or switch off the guard in Settings |
| Occasional `tool input is invalid JSON` | The model produced malformed tool arguments (often a trailing comma). Resend the same message; prompts already require strict JSON in small steps |

## Quick start

1. Start a new session and pick **CC Mode** — the capsule appears above the composer.
2. Describe what you want, e.g. "a pawnshop owner in Rain City with a thin world".
3. **Pre-writing confirmation comes first**: the model checks your request for basic facts such as the character's name and gender. If any is missing it stops and asks through DSH's `ask_user_question` card — **one question at a time**, each with concrete suggested options (the recommended one comes first, ready to click) and a free-text field if you want to answer in your own words. After you answer one item it asks the next; it does not dump a whole checklist at once. It sets a missing item only when you explicitly say “free to decide / you set it” for that item (per-item permission; “whatever / skip” is not permission). What you wrote is used verbatim, and other character settings you never mentioned are not filled in. Once confirmed it follows six steps: `cc_get_card` → `cc_patch_character` → `cc_patch_world` → `cc_add_lorebook_entries` → `cc_patch_greetings` → `cc_validate` → `cc_release_draft` (hand control back).
4. Open the capsule any time to watch progress (read-only while the LLM writes). After validation, refine, `★ Save Current` / `＋ Save as New`, or export.
5. Into SillyTavern: open the export dialog → **Import into SillyTavern** → Import.

## Features

### Studio (client)

- **Layout**: capsule → full-screen studio; **250px character-library rail on the left** (pick a card; grouped by card group; collapses to a 56px avatar strip) + **top anchor bar** (Overview / Character / World / Lorebook / Greetings / Relations / Shared book) + a persistent action group on its right (Validate / Export / Save / Clear); the seven sections render on **one scrolling page** (scroll to see the whole card, the anchor bar follows) with the `card.json` preview and CBS cheat-sheet folded at the bottom.
- **Document-style editing**: borderless auto-growing textareas, editable in place; long fields open a `⛶` modal with a snapshot so Cancel really rolls back.
- **5D worldbuilding**: Timeline / Factions / Geography / Power / Daily → `autoLorebook` generates entries with `@@position / @@depth / @@activate`.
- **ID-based CRUD**: save (overwrite when an ID is loaded) / save as new / rename / new / load / delete, with search and highlight; persisted to `cc-library/<id>.json`.
- **LLM draft lock**: while active the studio is read-only and load/import only open a preview; overwriting actions back up the draft to `cc-drafts/backups/` (up to 20 per slot).
- **Fix with the model**: every audit item carries "Fix with model", selecting a passage in the studio body pops up "Ask the model" (quoting the text and its location) — send the problem or a one-line request to the model (CC mode + an open session required) and it edits the draft with its tools.
- **Import / export**: `⬆ Import JSON/PNG/CHARX` (V2/V1 cards are upgraded to CCv3), `⬇ JSON`, `⬇ PNG`, `⬆ Embed into PNG` (strips old `ccv3/chara` chunks), `⬇ CHARX`.
- **Bilingual + light/dark**: follows `Settings → General → Language` live.

### CC Mode (33 model tools)

Pre-writing confirmation (**check** whether the name, gender and other basic facts are stated → **ask**: if any is missing, stop and use DSH's `ask_user_question` card — **one question at a time**, concrete suggested options first (the recommended one first), free text also accepted; after one answer ask the next; before everything is confirmed no card is written, no write tool is called and no draft is output → **user permission**: a missing item may be set only when the user explicitly says “free to decide / you set it” for that item, per item; “whatever / skip” is not permission → **generate**: stated facts are used verbatim, unmentioned other settings are asked first and never filled in) plus a six-step workflow with co-creation rules (each step asks first, also one question at a time via the card; a complete lorebook is ≥5 entries with at least one co-created). Each reply carries one `workflow.next` + `workflow.state` + `message`, plus `build`.

| Group | Tools |
| --- | --- |
| Workflow (mandatory) | `cc_get_card` / `cc_patch_character` / `cc_patch_world` / `cc_add_lorebook_entries` / `cc_patch_greetings` / `cc_validate` |
| Hand-off | `cc_release_draft` — validation passing means the card is done; call it to release the draft |
| Lorebook quality | `cc_simulate_trigger` / `cc_lint_lorebook` / `cc_patch_book_meta` |
| Entries | `cc_update_lorebook_entry` / `cc_delete_lorebook_entries` |
| Export & reset | `cc_preview_export` / `cc_new_card` (destructive, needs `confirm:true`) |
| Relationships | `cc_get_relations` / `cc_patch_relations` / `cc_render_relations` / `cc_group_check` |
| Groups | `cc_list_groups` / `cc_create_group` / `cc_rename_group` / `cc_delete_group` / `cc_set_card_group` |
| Shared lorebook | `cc_get_shared_book` / `cc_patch_shared_book` / `cc_promote_shared_entries` / `cc_apply_shared_book` |
| Saved library | `cc_list_library` / `cc_save_to_library` / `cc_load_from_library` / `cc_delete_from_library` / `cc_rename_in_library` / `cc_get_library_entry` |

### Time anchoring (anti time-drift, 0.16.0)

The usual failure is "previous scene in the morning, next scene at night". CC Mode now writes two ST fields into every card (`cc_validate` refuses without them):

- `system_prompt`: every reply must start with `[时间：YYYY-MM-DD HH:MM]`; time only moves forward, matches what happened, and never jumps between times of day without a transition; an explicit user instruction ("the next day") wins. The template keeps ST's default base sentence.
- `post_history_instructions`: a pre-generation check — what was the previous timestamp, how long did this scene take, does it cross a time period; the check itself is not printed, only the new timestamp.

**0.17.0 adds three optional layers that put the check closer to generation:**

- **Character's Note (`depth_prompt`, written automatically)**: ST injects it within the last 4 messages every turn — closer than Post-History, and independent of ST's `prefer_character_*` switches; in group chats each member card contributes its own.
- **World Info "time anchor" constant entry** (`cc_patch_world({timeLore:true})`): injected every turn. ⚠️ ST does not turn a card's `character_book` into a world book automatically — put it in the group's shared book (the one-click import sends the book first), or Import Card Lore manually / export a standalone lorebook.
- **Variable placeholder** (`cc_patch_character({timeVariable:true})`, advanced): appends `{{getvar::cc_story_time}}`. ST expands `{{getvar}}`, but **the card cannot write the variable itself** (a `{{setvar}}` in model output is not executed, and a card cannot carry Quick Replies) — maintain it with a Quick Reply / `/setvar` on the ST side; with no variable set the template falls back to the timestamp in the text.
**Custom eras / fictional calendars (0.18.0-alpha.2)**: the anchor is no longer ISO-only. Dual-track is recommended: `[时间：1287-09-12 07:40]（天启三年九月十二·辰时）`; a pure fictional calendar can write `[时间：天启三年九月十二 辰时]` directly (it passes, with a warning to add the ISO prefix for comparison); `cc_patch_greetings` accepts `startAnchor` to fill any era prefix. Card authoring only validates the format — runtime continuity is still up to the model.

`first_mes` also carries a starting timestamp (`cc_patch_greetings` can fill it from `startTime`). ST has `prefer_character_prompt` / `prefer_character_jailbreak` on by default, so it works right after import; **if you customised the Main Prompt in ST, the card's system_prompt replaces it** (the template keeps the base sentence). This is a soft constraint: it greatly reduces drift, but cannot guarantee 100%.
### Setting canon (0.19.0)

In-chat continuity errors cannot be stopped by the plugin — once a card is imported into ST / Risu the plugin is gone. What matters is **what the card carries**. Before delivery, CC Mode compresses a card's setting into a short "setting canon" (≤12 rules, ≤40 characters each: one entity + one fact that must not be violated) and compiles it into three places:

- **Character's Note (`extensions.depth_prompt`, main carrier)**: injected by ST every turn near the latest messages, unaffected by `prefer_character_*` — the user does nothing.
- **Post-History (`post_history_instructions`)**: only a one-line arbitration sentence ("if the text conflicts with this, this wins; pause the plot rather than rewrite the setting") — the full canon is **not** repeated here; reading the same fact list twice per turn is pure waste.
- **World-book constant entry "设定铁律"**: `@@position after_desc` + `constant`. ⚠️ Like the "时间锚定" entry, ST does **not** turn a card's `character_book` into a world book by itself — it needs Import Card Lore, a shared book, or a standalone lorebook export.

**Per-turn fixed cost** (measured: 1 CJK char ≈ 1 token, other chars 4 ≈ 1): with 12 rules, about **1000 tokens/turn** — system_prompt 440 (time rules + canon pointer, replacing ST's 30-token default sentence) + post_history 231 (time self-check + arbitration line, replacing the empty jailbreak) + Character's Note 337 (time self-check + full canon). The full canon appears once; if the in-card world book is loaded too, add about 320 (two constant entries).

Submit it with `cc_validate({canon:[{subject,fact}]})`; when omitted the tool derives a draft from existing content (`source=derived`, with a warning asking the user to confirm). Gates: over-length, two different facts for one entity, two same-named entries with different content → `valid=false`; a manual entry's topic missing from the canon → warning (trigger-only entries can opt out with `skipCoverage: true` instead of padding the canon). The Studio "Validate" button shows the full list, including both quoted sides of a conflict; if injecting the canon pushes the card over `token_budget`, the result carries a `budgetHint` with the exact `cc_patch_book_meta` call to make.

**Capability boundary**: the plugin only performs computable checks (length / duplicates / coverage / polarity words) and **does not judge semantic contradictions** — "the debt is settled" and "we still reconcile at year end" can coexist. Semantic conflicts need a human (or a reviewing subagent) to compare rule by rule.

### Unsettled-hook detection (anti detail-loop, 0.21.0)

Small models latch onto a bowl of porridge: if a detail is in an **unfinished state** in the first message ("the porridge is still warm", "the phone is still on"), the model treats it as a pending todo and recycles it every turn, reinforcing itself.

The seed of the loop is not in the runtime — it is in the **opening**. So this layer runs at card-authoring time with zero runtime tokens:

- Scans `first_mes` / `alternate_greetings` / `group_only_greetings` for "object + unfinished state" (still warm / not turned off / not finished / half-done / simmering; food word + 还/在/正/没/热/凉/剩).
- If a hit has **no closing marker within that segment and the next two** (already poured out / turned off / finished / over…), one summary warning with up to 5 samples and how to fix it.
- **Does not scan** `mes_example` (few-shot examples are not current scene state) or `scenario` (a setting document with many static objects and high false-positive risk).
- Heuristic only, **never blocks export** (`valid` is unaffected); visible in the Studio "Validate" panel.

Two ways to fix: close it in the opening ("the porridge has been poured out"), or delete the hook.

**If it still loops after importing into ST, that is a runtime problem.** In-card rules are secondary; the runtime outcome depends on the model and ST's parameters/regexes (turning off "Show thoughts", `temperature`, output filtering) — no card can guarantee it, and this plugin injects nothing at runtime beyond `depth_prompt`.

### DeepSeek tuning (0.29.0, off by default)

Targets DeepSeek's "fish eight-legged" cadence (short lines like `我记下了` / `行，我认` / `声音比刚才稳`). A **default-off** switch on the plugin detail page:

- When on, it lists three SillyTavern parameter suggestions (turn off "Show thoughts" so temperature applies, `temperature` 1.3–1.5, keep the style constraint in one place), grounded in SillyTavern 1.19.0 source.
- It also offers "⬇ Export ST regex scripts": three regexes (self-markers / comparison clauses / self-commentary) that filter the output side once imported into ST's regex extension. The single source of truth is `lib/yubagu.js`; the host's `cc_yubaguScripts` endpoint assembles the JSON for the client to download.
- **Authoring-time check**: with the switch on, the Studio "Validate" report gains a "Style (DeepSeek)" group that scans the opening and `mes_example` for baked-in cadence (examples get imitated every turn, and a runtime regex cannot remove them). Each item shows samples and offers one-click "✨ Have the model fix it"; warnings only, never blocks export.
- **Removable as a block**: all logic lives in `lib/yubagu.js`, marked `DEEPSEEK-TUNING` across the repo, with a 7-step removal checklist in its header — when the model stops doing this, delete it cleanly ([docs/deepseek-yubagu-tuning.md](./docs/deepseek-yubagu-tuning.md) §4).
- The switch is **advice and export only**: it never writes a card, never alters export output and never touches the model — with it off, behaviour is identical to 0.28.x (the validate group does not even appear). Full evaluation and settings: [docs/deepseek-yubagu-tuning.md](./docs/deepseek-yubagu-tuning.md).

### Relationships & shared lorebook

- **Relationships**: direction × type × strength; nodes are saved cards or in-card NPCs; group membership lives in the library entry's `meta.groupId`. Rendered into the `<!-- cc-relations:begin … -->` marker section, idempotent and previewable.
- **Group shared lorebook**: one book per group at `<DSH_HOME>/cc-books/<groupId>.json`; member cards keep only private entries. Migrate with `cc_promote_shared_entries` (dry-run by default, only removes byte-identical copies) and `cc_apply_shared_book`.
- **Two export shapes**: the CCv3 standalone `lorebook_v3` for clients that know the spec; SillyTavern only accepts `{entries:{…}}` — both buttons have their audience.

### Export & SillyTavern import

- Export is a **standalone dialog** opened from the bottom-left entry, the overview button, or a saved-card row (JSON / PNG / Embed / CHARX / Validate). A card-row Export sends that card by `cardId` — no need to load it first.
- Shared-book scope follows the export target: a saved card uses its own group, the draft uses the current group; no group means no binding.
- **One-click import into a local ST**: the dialog probes `http://127.0.0.1:8000` (address editable, optional Basic auth; the password stays in this session only). On success: the host opens a CSRF session, imports the lorebook first, rebinds the card copy to the world name ST reports, then imports the PNG card. Same-name books are skipped unless overwrite is ticked; existing cards are never overwritten; optional cover image. Requests run on the host because ST's default CORS refuses browser cross-origin calls; the local draft and library are untouched.

## Compatibility & permissions

- **Supported**: dsh `^0.3.0-rc.1` (`engines.dsh` in `package.json` — the only field the runtime reads; the 0.1.x line is unsupported since 0.12.0, the 0.2.0 / 0.2.1 lines since 0.26.0, and **the whole 0.2.x line since 0.38.1**), Node `>=22`, zero runtime dependencies, no install lifecycle scripts.
- **Verified builds** (`dsh.compatibility.dshReleases`): `0.3.0-rc.1` (floor, the current desktop build) — compatible. **Dropped** (not in the matrix): `0.2.2-rc.1`, `0.2.2-rc.2`, `0.2.2-rc.3`, `0.2.3-alpha.2`, `0.2.3-alpha.3` and `0.2.3-alpha.4` (the floor and verified builds of 0.26.0 ~ 0.38.0 — stay on plugin 0.38.0 if you are on those dsh builds), plus the older `0.2.0-rc.1`, `0.2.0-rc.2`, `0.2.1-alpha.1`, `0.2.1-rc.2`, `0.2.1-rc.3`, `0.2.1-rc.4`, `0.2.1-rc.5`.
- **Storage permission**: four directories under `<DSH_HOME>` (`cc-drafts/` / `cc-library/` / `cc-groups/` / `cc-books/`); only one environment variable (`DSH_HOME`).
- **Network**: one outbound path only — the export dialog's import into the local ST address you enter (default `127.0.0.1:8000`). It runs in the host; the browser never connects directly. Update checks are delegated to dsh's built-in feature since 0.20.0.
- **DSH STORE**: writing drafts/cards and reading `DSH_HOME` are core features and trip the file/credential signals, so the plugin is listed as `user-reviewed` (per-run confirmation). The runtime code is not changed to appease scanners.

## Development

```bash
npm test    # all test files, serial; must be green
```

- `lib/client.js` → reload the page; `lib/index.js` / presets → restart dsh.
- Architecture and hard rules (three halves, RPC wire protocol, single-layer preset delivery, storage roots, test isolation, compatibility matrix, past traps) live in [AGENTS.md](./AGENTS.md).

## Changelog

Full history: [CHANGELOG.md](./CHANGELOG.md) (0.12.0 onwards).

- `0.41.1` **Pre-writing confirmation now uses one-question-at-a-time cards**: the 0.41.0 gate made the model dump missing items for name, gender, opening, world and lorebook into one huge list. It now uses DSH's `ask_user_question`: missing items are split into small questions, one per call, with the next asked only after the previous answer. Every question offers the model's concrete suggested answers as options (the recommended one first, marked `(Recommended)`, ready to click) and also accepts free text typed into the card (`selected` and `custom` both count as the answer). Questions no longer pile up in the reply body; options are only proposals, never written before the user answers. Synced across persona, the five write-tool descriptions and `workflow.next`; persona budget 1900 → 2160 (currently 2121).
- `0.41.0` **Pre-writing confirmation gate (check → ask → user permission → generate)**: before writing a character card the model checks your request item by item for the name, gender and other basic facts. If any is missing it stops, lists exactly what is missing and waits for your reply; before that it writes no card, calls no write tool, sets nothing by itself and outputs no draft. A missing item may be set only when you explicitly say “free to decide / you set it” for that item (per-item permission; “whatever / skip” is not permission). What you wrote is used verbatim, and other character settings you never mentioned are not filled in. Synced across persona, the step 1–5 write-tool descriptions and `workflow.next`; removed the old “if the user says whatever/skip, infer and fill in” rule; persona budget 1550 → 1900 (currently 1851).
- `0.39.1` **Removed the “+ Group” button from the top action bar**: creating groups now goes only through the 📁 group manager dialog in the library header (added in 0.39.0); the old input dialog, its state and its copy are gone too. `store.createGroup` no longer switches the current group — creating one keeps whatever group / relations view you were on.
- `0.39.0` **Group manager**: a new 📁 group-manager icon button sits in the library header next to the title (left of the ⋯ menu; its tooltip explains it) and opens a group manager dialog — create, rename and delete groups all in one place, with each row showing its card count / shared-book entries. Before, groups could only be added from the action bar while rename/delete were buried at the bottom of the Relations section. Delete still asks for confirmation and keeps the old rule: no confirm dialog, no delete. Deleting the current group clears the relations view and shared book; deleting another group leaves what you are viewing intact. Creating a group from the manager does not steal the current group.
- `0.38.1` **Adapted to dsh `0.3.0-rc.1`**: `engines.dsh` was still `^0.2.2-rc.1` (upper bound `<0.3.0`), so the runtime refused the plugin and skipped the whole bundle at composition time (startup log: `dsh: skipping profile bundle "@xia-sc/dsh-cc-studio"`), taking the capsule, the studio and the `CC Mode` preset with it. The floor is now `^0.3.0-rc.1`. All 23 breaking items between `0.2.3-alpha.4` and `0.3.0-rc.1` were checked against the plugin's surfaces — **zero hits** — and the preset row set was diffed against the `standard` preset of 0.3.0-rc.1 (its new `tool-cordis` / `tool-document` rows are intentionally not added). The 0.2.x line is no longer supported: stay on plugin 0.38.0 if you are on those dsh builds.
- `0.38.0` **Updating existing cards**: with several same-named cards the plugin no longer guesses (`/api/characters/all` has no order guarantee, so picking the first one is a coin flip) — it returns the candidates and only overwrites the one you pick, via an explicit `overwriteAvatar`. Before overwriting it reads the old card back and reports the snapshot (description length / lorebook entries / create date). Verified against the ST 1.19 source: overwrite replaces the PNG in place, **chat history is kept**, and fields are fully replaced; `/api/characters/edit` cannot be used (it drops the in-card lorebook).
- `0.37.0` **Isolated testing no longer reads real user data**: new env var `CC_NO_LEGACY_ROOTS=1` — when set, `dataRoots` returns only the primary root and never falls back to `~/.dsh`. Needed for isolated instances that only override `DSH_HOME`: `homedir()` still points at the real profile, so reads would surface the real groups/cards, and the delete paths (which remove same-named copies from *both* roots) would delete real data. Only `dataRoots` changes — every `*Dirs()` helper and the delete paths degrade to a single root. Off by default; unset means the previous behaviour.
- `0.36.0` **Structural refactor: three hot files split, zero behaviour change**: the relations graph now lives in `lib/relations.js` (types/labels/markers plus resolve/render/splice, so the host half and the tool half no longer each keep an identical copy), unresolved-hook detection moved to `lib/hooks.js` with shared string helpers in `lib/text-util.js`, and the first batch of the host half moved into `lib/host/` (`shared.js` for data roots / atomic writes / content fingerprints, `log-io.js` for log IO). Also adds the size-baseline ratchet `tests/size-budget.test.mjs` (per-file baseline, down only) and the `readHostSource()` source guard. Export surface, on-disk paths, response fields and UI behaviour are unchanged.
- `0.35.0` **Read-back verification after importing into SillyTavern + fix for "a deleted card comes back after a restart"** (merged release): once the push succeeds, the plugin reads the card back by the file name ST actually wrote and checks the three injections (time rules / pre-generation self-check / canon), the in-card lorebook count, and whether the world binding really landed — reporting "all N items match" or listing the ones that did not, and never re-importing. It also fixes a quieter bug: the empty card used to clear the draft has no name, so the host write gate rejected it — the UI was cleared while the old draft stayed on disk and came back after a restart. The write gate no longer requires a name (export and save-to-library still do), and any write failure is now surfaced in the UI.
- `0.34.0` **Read-back verification after importing into SillyTavern**: once the push succeeds, the plugin reads the card back by the file name ST actually wrote and checks the three injections (time rules / pre-generation self-check / canon), the in-card lorebook count, and whether the world binding and lorebook really landed; the import result area reports "all N items match" or lists the ones that did not. It **reports only and never re-imports** (so your edits in SillyTavern are never overwritten); ST sanitising the card name is reported as informational, not as an error.
- `0.34.0` **Split `lib/agent.js` (3953 → 95 lines)**: the 33 tools moved into `lib/tools/*.js` by domain, with the draft runtime, the card/group/shared-book store, workflow state, five-dimension constants and the time templates each in their own module, and the tool return contract centralised in `lib/tool-envelope.js`. Pure code movement — exported surface, tool descriptions, storage paths and response fields are unchanged.
- `0.33.0` **Persona budget, step two (2115 → 1462 chars, -31%)**: information that only matters while calling a tool moved into that tool's description — per-step field lists, decorator and CBS syntax, the canon length cap, and the ST Main/Jailbreak mapping. The persona now keeps only the order, the gates and three behavioural anchors, so the rules are no longer diluted; the ratchet in `tests/persona-budget.test.mjs` tightened to 1550.
- `0.32.2` **Four loose ends of the merge**: `cc_update_lorebook_entry` no longer claims to write back `extensions.cc_world` (that step no longer exists on new cards); the studio's "quote selection" now points at the real carrier entry; `cc_patch_world` now literally stops writing (with every dimension backed by an entry, the `extensions.cc_world` key is gone entirely); and typing in the world panel while read-only is no longer reverted by the next poll.
- `0.32.1` **Save-time healing now covers load and import too**: 0.31.0 only hooked three draft-writing endpoints, while slot migration, loading from the library and PNG/JSON/CHARX import all write through `setDraftFor` directly — so importing an old card never migrated it. The healing now lives in that single host-side write point (symmetric with `setDraft` in the preset half), and the load response no longer hands the client an un-healed copy.
- `0.32.0` **The export preview now says, per dimension, where the text lives**: after the merge, dimensions with a card entry are stored once; dimensions **without** an entry (`autoLorebook:false` or covered by a shared book) exist only in the five-dimension field and never become lorebook entries. The preview returns `worldStorage` for each dimension and warns that those need a shared book (or explicit entry generation) to take effect — the exported copy **deliberately keeps** them, because dropping them would delete content.
- `0.31.0` **One source for the five dimensions (step 2: stop double-writing, heal on save)**: when the two copies are identical, saving removes that dimension from `extensions.cc_world` — the card stores the text once (in the entry). Dimensions that genuinely disagree are **left untouched** and keep being reported by the drift probe. Deleting a five-dimension entry now returns its text to `cc_world` instead of dropping it, and the export preview's duplicated-character count is now normally 0.
- `0.30.1` **Entry ids are unique on the host side too**: 0.29.8 only fixed the three sites in the preset half; `cc_patchDraft` in the host still used the old generator (the single-entry path used `random(1000)`, narrower than the one that broke CI). `newEntryId` now lives in the group layer and is shared by both halves and the host endpoint — two quick "add entry" clicks in the same millisecond no longer produce the same id.
- `0.30.0` **One source for the five dimensions (step 1: unified reads, single write target)**: the world definition used to be stored twice (`extensions.cc_world` and the auto lorebook entries) and either side could be written — that is how "I edited it in the studio, the chat still shows the old text" happened. Reads now follow one rule (a `cc_world_ref` entry wins, `cc_world` is the fallback) and writes land in the same place (edit the entry and keep its `@@` decorator lines, or write `cc_world` when there is no entry); the studio panel, the canon fingerprint/derivation and the group drift check all share it. This release still keeps both in sync — step 2 stops writing `cc_world` and heals it on save.
- `0.29.8` **Fix entry id collisions**: `Date.now()+random(10000)` collided when a five-dimension rebuild emitted five ids in the same millisecond (~0.1% per rebuild); the collision made "update by id" hit a different entry — single-entry toggles appeared to do nothing and CI failed intermittently. Id generation now de-duplicates against the card's existing entries, shared by all three generation sites.
- `0.29.7` **Fix `cc_patch_world` rebuilding only the trigger keys**: `constant` / `priority` / `enabled` / the decorator prefix used to be reset to hard-coded defaults — turning "power" into a non-constant entry (to save per-turn tokens) was silently undone by an unrelated rebuild that only touched "daily" (measured ~400 extra tokens per turn). Rebuilds now inherit every manual adjustment, force `constant` and `@@activate` to agree, and add an explicit `loreFlags` override plus an `autoLoreFlagsKept` receipt; entry ids are still regenerated, so reference entries by name / `extensions.cc_world_ref`.
- `0.29.6` **The remaining twelve P2/P3 audit items**: group ids are now **validated as-is** (`"a/b"` used to be scrubbed into `ab`, silently reading/writing someone else's group; `""` produced a `.json` hidden file); shared lorebooks are no longer created for non-existent groups; library save/load/get all normalize the card shape; JSON import gained an 8MB / 200-entry cap; group and shared-book rev locks are now real CAS (check and write share the same read); promote pre-reads every card and returns `partial` plus a retry hint; `cc_patchDraft` no longer writes `"[object Object]"` for objects; the collapsible preview serializes only when expanded (no more per-frame stutter); the `visibilitychange` listener is cleaned up; Chinese lore counts read "条世界书"; corrupted PNGs report "block structure damaged" instead of "not a CCv3 PNG"; the yubagu audit counts every comparison clause in a paragraph.
- `0.29.5` **Merges two release packages (the previous one was never published): the three five-dimension issues plus the audit's security and consistency fixes**: library entry ids now go through a whitelist (previously `id:"../cc-drafts/…"` could read or even delete another session's draft); "delete library card" and "delete group" now **abort** when no confirm dialog is available (they used to delete outright); renaming a card is no longer silently rolled back by the next save; library tools return `{ok:false}` instead of throwing a raw `ENOENT` that leaked local paths; model-side loading now backs up the draft first; the validation report key gained `rev` (stale conclusions are invalidated after edits); a `validate` response no longer gets attributed to a card you switched to mid-request; "save current" is blocked while read-only; the diagnostic log export no longer embeds an absolute local path; CHARX inflation is capped (zip-bomb guard); drafts, library cards, groups and shared books are written atomically. Also: `npm test`'s hand-written list had missed the new tests — now guarded by a test.
- `0.29.3` **Fix a contract drift in "let the model fix it"**: `cc_promptSession` called `sessionController.prompt` without `mode`, which is now a required field. The internal call skips boundary validation and happened to land on `else followup`, so it worked while nobody noticed — the same request through `/api/session/prompt` is rejected with `gateway/input-invalid`. Now it sends `mode: "queue"` (same semantics as typing in the composer), guarded by a regression assertion and verified on the current desktop build through both paths.
- `0.29.2` **`engines.dsh` added**: `package.json` only carried `dsh.compatibility` (metadata for the store and the docs), while dsh reads `engines.dsh` at runtime — so the plugin declared compatibility without the runtime ever seeing it, and no version was ever refused. Both fields now exist with the same `0.2.2-rc.1` floor, guarded by a regression test (present / not `workspace:` / both floors agree).
- `0.29.1` **Matrix gains dsh `0.2.3-alpha.3`** (the current desktop build): isolated verification passed (all three runtime mounts active, the L2 composition identical byte-for-byte to the rc.1 snapshot, the full L3 smoke at 0 failures, `agentPresets/list` returning `cc` with no `broken`); runtime code unchanged. Of 31 breaking entries only the tool-registry root change and React 19 touch the plugin, and both pass.
- `0.29.0` **DeepSeek tuning (off by default)**: a new switch on the plugin detail page. When on it shows SillyTavern parameter advice (turn off "Show thoughts" so temperature applies, temperature 1.3–1.5, keep the style constraint in one place), offers "⬇ Export ST regex scripts" (three regexes checked against SillyTavern 1.19.0 source: self-markers / comparison clauses / self-commentary), and adds a "Style (DeepSeek)" group to the Studio "Validate" report (scans the opening and `mes_example`, warnings only, one-click model fix). All logic lives in one file under the `DEEPSEEK-TUNING` marker with a 7-step removal checklist.
- `0.28.2` **Settings moved to the plugin detail page**: log level, draft polling, auto-validate and the rest now live on the plugin detail page instead of a separate Settings entry; the page shows one concise feature image (`meta.detail`) rather than falling back to the full README.
- `0.28.1` **Matrix gains dsh `0.2.3-alpha.2`** (the current desktop build): isolated verification passed (all three runtime mounts active, the L2 composition identical byte-for-byte to the rc.1 snapshot, the full L3 smoke at zero failures); runtime code unchanged. alpha.1 raised the Node floor (24.22.3 / 26.13.1), which the desktop's bundled Node already meets.
- `0.28.0` **Diagnostic log**: pick a level in Settings (off / errors / warnings / info / debug); it records endpoints, the first 8 chars of ids, error codes and timings (never card names or card text), and "Export log" downloads a file you can send back as-is.
- `0.27.3` **No more silent link failures**: when the client cannot reach dsh the studio shows a red bar with the endpoint, the error code and a Retry button; an unreachable library no longer pretends to be empty, and orphan drafts get a "Clear draft" exit — the earlier "won't delete / won't save" reports were exactly this kind of silent failure.
- `0.27.2` **"Last card won't fully delete"**: deleting a card from the library now clears the draft in memory and writes an empty draft to disk (through the creation lock if needed), so you no longer end up with an empty library while the deleted card still fills the studio and Delete is greyed out.
- `0.27.1` **Fix duplicate same-named cards when importing to SillyTavern twice**: the import checks `/api/characters/all` first and adds an "overwrite the same-named card" switch (off by default); without it the UI says exactly which file was saved instead of silently producing a second card.
- `0.27.0` **RPC transport moved onto the official `/api` shared channel** (architecture change, same external behaviour): host endpoints now register `/api/cc-studio` through `connection.fetch.register`, so dsh owns authentication and body limits; the ~200-line hand-rolled wire layer is gone and the client `rpc()` uses same-origin fetch. **Restart dsh and reload the page** — old client and new host do not interoperate in this version.
- `0.26.1` **Matrix gains `0.2.2-rc.3`** (the current desktop build): isolated verification passed (L2 composition, full L3 smoke, and every package the preset names resolving inside the rc.3 install tree). Runtime code unchanged; the extra `tool-office` / `interrupt:false` / `customSkillDirs` rows in rc.3's `standard` are capability differences and stay out.
- ⚠️ **Important update** `0.26.0` **compatibility floor raised to dsh `0.2.2-rc.1`** (breaking): the 0.2.0 / 0.2.1 lines are no longer supported, so upgrade dsh before updating this plugin; the legacy `modelSelectionSettings` double-write is gone, the CC preset regains `tool-schedule` and `tool-plugin-market` (the latter disabled) to match rc.1's built-in `standard`, and the composition snapshot is generated from rc.1.
- `0.25.4` **Second false-positive fix**: the first card switch after creating a session or reloading no longer asks "not saved to the library yet" — the saved baseline now comes from the host (the library card's content fingerprint), and both halves use the same key-order-independent fingerprint.
- `0.25.3` **False-positive fix**: switching between cards no longer asks "not saved to the library yet" when nothing actually changed — the draft fingerprint ignores the `modification_date` the host refreshes on every write, while real content edits (including model writes) still get caught.
- `0.25.2` **Empty state**: with no card at all, the overview no longer dumps a screen of audit errors — it offers "let the model start / import / browse the library" instead.
- `0.25.1` **Delete fix**: deleting the currently loaded card now clears the draft too, so switching cards is never blocked by a bogus "unsaved" prompt and the last card can always be deleted.
- `0.25.0` **Action-bar "⟳ Refresh"**: re-pull the draft for the current session in one click when the workshop still shows an old version (skips the 500ms throttle; preview cards are not replaced).
- `0.24.3` **Auto-save on validate + switch guard**: a passing `cc_validate` now saves the card to the library automatically (`autoSave:false` opts out), and loading or importing over an unsaved draft asks first (save-then-switch is one click), so a forgotten save no longer loses the card.
- `0.24.2` **Persona trimmed by 19.7%** (2634 → 2115 chars, deduplicated without losing any rule) + **test infrastructure**: shared `tests/harness.mjs`, `release-notes` turned into a pure function (so `npm test` finishes in restricted environments), L2 composition snapshot, L3 live smoke, and a manual-trigger e2e workflow.
- `0.24.1` **Removed the action-bar "Ask the model" button** (duplicated the selection bubble) and **fixed the audit not refreshing when switching cards**: the result is keyed by card id + rev and is invalidated plus re-run after a load or a model write.
- `0.24.0` **Fix with the model**: "Fix" no longer just scrolls to a section — the audit item or the action bar sends the problem to the model; the Host gained `cc_promptSession` (via `sessionController.prompt`, equal to a user message), with empty / no-session / non-CC / too-long rejected before sending.
- `0.23.0` **Consolidated library entries, visible groups, audit report**: Rename and + Group moved from the left ⋯ menu to the top action bar and now open an input dialog (no inline input, no `window.prompt`); Save-as-new removed; the ⋯ menu only imports. Library cards are grouped into sections (one small heading per group with a count), and the collapsed avatar strip separates groups with tick marks. The Overview audit is now a six-group report (Structure / Time anchoring / Setting canon / Unsettled hooks / Lorebook / Other) where every item carries a one-line "How to fix" and a jump-to-section button; the export dialog only keeps a summary. Also fixes the dead end where the relations view had no way to pick a group after 0.22.0 flattened the list.
- `0.22.1` **Fix: anchor highlight not following scroll**: after opening the workshop, manually scrolling the body left the top anchor highlight frozen (the scroll listener was never attached); clicking an anchor no longer gets its highlight overwritten by sections passed during the smooth scroll, and scrolling to the bottom now highlights the last section.
- `0.22.0` **Workshop layout rework**: the left nav column became a top anchor bar with a single scrolling page (scroll to see the whole card); the character library moved to a 250px left rail; Validate/Export/Save/Clear now live in the anchor bar; the host `validate` endpoint gained time-anchoring and lorebook-quality checks (write gate separated from content audit).
- `0.21.0` **Unsettled-hook detection**: at card-authoring time, scans the three opening fields for "object + unfinished state" (porridge still warm / phone still on) and suggests closing it in the first message; zero runtime tokens, never blocks export. The computable half of the anti detail-loop.
- `0.20.1` **Plugin metadata**: adds `locale/zh.json` / `locale/en.json` so Plugin Manager and Settings show "角色卡工坊" / "Character card studio" with their descriptions before activation; also records dsh `0.2.2-rc.2` as verified in the compatibility matrix.
- `0.20.0` **Removes the Settings "Plugin updates" block**: dsh `0.2.2-rc.1` ships a built-in update check, so the duplicate entry (including the `cc_checkUpdate` endpoint and the npm query) is gone; the plugin now has a single outbound path (ST import).
- `0.19.2` **Fixes the stale loop**: re-submitting a byte-identical canon now refreshes the fingerprint and clears `canon-stale`; `cc_add_lorebook_entries` / `cc_update_lorebook_entry` accept `skipCoverage` (trigger-only settings need no canon rule); `cc_validate` returns a structured `budgetHint` when over budget; both warnings now say how to resolve them.
- `0.19.1` **Fixes 3 bugs from 0.19.0**: derived canon always exceeded its own limit (every existing card became `valid=false`), the polarity word list treated time adverbs as polarity words, and pure-rule entries were counted as coverage gaps; also adds `canon-stale`, a concrete budget suggestion, and a derived preview in `digest`.
- `0.19.0` **Setting canon**: compress the setting into ≤12 short rules and compile them into Character's Note / Post-History / a world-book constant entry so ST reads them every turn; `cc_validate` gains canon gates and a consistency list (visible in the Studio "Validate" panel), and `cc_get_card({digest:true})` returns a fact digest that never gets context-pruned.
- `0.18.0` **Stable release**: includes the 0.17.0 time-anchoring work and the 0.18.0-alpha.2 custom-era support (lenient anchor + dual-track + `startAnchor`).
- `0.18.0-alpha.2` **Custom eras in the time anchor** (Issue #6): lenient anchor + dual-track wording + `startAnchor`; fictional calendars pass (with an ISO-comparison warning).
- `0.18.0-alpha.1` First Alpha: pre-release publishing (`npm publish --tag alpha`, `latest` untouched; Release marked `--prerelease`); same features as 0.17.0.
- `0.17.0` **Time anchoring, deeper**: `Character's Note` (`depth_prompt`) is written automatically (ST injects it near the last messages); optional World Info time-anchor entry and a `timeVariable` placeholder (needs an ST-side Quick Reply to maintain).
- `0.16.0` **Time anchoring (anti drift)**: every card gets a `system_prompt` (replies start with `[时间：…]`, time only moves forward) and `post_history_instructions` (pre-generation check), plus a starting timestamp in `first_mes`; validation fails without them.
- `0.15.1` **Added**: one-click import into a local SillyTavern from the export dialog (host does the CSRF session → lorebook first → bind by the returned name → PNG card; same-name books are skipped, existing cards are never overwritten; optional cover and Basic auth). **Fixed**: JPG/WebP covers are converted to PNG, and a non-PNG cover / unknown error no longer masquerades as "SillyTavern not detected".
- `0.14.2` A saved card's shared book follows that card's own `meta.groupId` (fetched with `cc_getBook`, shown with a group badge).
- `0.14.1` Export is decoupled from loading: a card-row Export exports that saved card (`cardId`).
- `0.14.0` Export became a standalone dialog instead of a middle-pane page; three entry points open it.
- `0.13.0` The CCv3 spec core and the SillyTavern layer split into `lib/compat/` (core + target adapters), so adding a platform is one adapter.
- `0.12.1` / `0.12.0` Adapt to dsh `0.2.2-rc.1` (preset subpath change); raise the floor to `0.2.0-rc.2` and collapse preset delivery to one declaration layer.

## License

MIT. See [CHANGELOG.md](./CHANGELOG.md) and the repository `AGENTS.md` for references.

# FCSS Secret Santa Planner

<img align="right" height="160" alt="Furry Creative Secret Santa" src="static/SS_Soon.png"/>

Check it live on [shirodork.github.io/FCSS-Secret-Santa/](https://shirodork.github.io/FCSS-Secret-Santa/) 🎄

Adapted by Maple for FCSS from the original [Mael.dev Secret Santa planner](https://mael.dev/secretsanta/), and updated to fit our needs.

FCSS always remains a free event for everyone. If you'd like to help cover
development costs, you can [donate on Ko-fi](https://ko-fi.com/maplebork).

## Import and export FCSS assignments

1. In Google Sheets, open **Temporary Sorting Data** and download that sheet as
   CSV, including its headers in columns A:G. The planner uses A (Santa), B
   (exclusions), D (human characters), and E (drawing preferences). It ignores
   C and any existing assignments or links in F:G.
2. Choose the event year in the planner, then upload the CSV under **Import FCSS
   spreadsheet**. You can also paste the CSV or copied A:G cells, including the
   header row. Keep all rows from the header through the last Santa, including
   blank rows between participants.
3. Review the participants, restriction counts, and notices before choosing
   **Apply import**. Applying replaces only the selected year's roster and clears
   its assignments; additional instructions are preserved. Imported names and
   restrictions are locked. Update the sheet and reimport for changes, or use
   **Clear imported roster** and confirm to start again.
4. Generate pairings. The planner checks that everyone gives and receives once
   and that all restrictions are satisfied. Changed or invalid assignments cannot
   be copied or exported.
5. **Export as CSV** downloads three columns: `Santa`, `Recipient`, and
   `Reveal link`. Each link is generated for its Santa and includes the additional
   instructions. Keep the assignment list private; share each link only with the
   corresponding Santa.
6. To transfer the assignments into the original sheet, confirm that column A has
   not changed or been reordered since the import, then choose **Copy F:G for
   spreadsheet**. Paste at **Temporary Sorting Data!F2**. This copies recipients
   and reveal links without headers, preserving the source row order and interior
   blank rows. If column A changed, reimport and regenerate before copying.

The import and assignment data stay in the selected year's browser storage. This
workflow does not update Google Sheets automatically or send Discord messages.
The manual participant editor remains available when no FCSS roster is imported.

Block-list exclusions are directional: Alice excluding Bob prevents Alice from
drawing for Bob, without automatically blocking the reverse pairing. A Santa
whose drawing preference is **No Humans** cannot receive an **All Human**
recipient; **Some Human** recipients remain eligible because they have nonhuman
characters. Self-assignments are always forbidden. The matcher either finds a
complete assignment satisfying every restriction or reports that none exists;
it never relaxes restrictions to force a result. Missing human metadata or
duplicate usernames must be corrected before import. Unmatched block-list names
are shown for review as possible historical participants or typos.

## Development

The planner defaults to event year **2026**. Choose a year before editing its
participants, pairing rules, assignments, or instructions; each year is saved
separately in the current browser. Switching years restores that year's data.

Older browser data without a year appears under **Unassigned saved data**. Review
its roster, rules, assignments, and instructions, choose the correct year, then
import it into an empty year. Importing preserves the original saved data and
never replaces an existing year's work. Starting 2026 does not automatically load
last year's roster or assignments.

Use Node.js 20 or later and the Yarn version pinned in `package.json`:

```sh
corepack enable
yarn install --immutable
yarn dev
```

Run `yarn test` for the tests, `yarn build` for the production site, and
`yarn preview` to preview it locally.

## GitHub Pages

In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.
The deployment workflow tests, builds, and publishes `dist` on every push to
`main`. The build uses the repository name as its base path and creates HTML
entry points for shared assignment links so they work on direct visits and
refreshes. Build and deployment run in separate jobs with a unique artifact name
for each build attempt. Retry a failed deployment with **Re-run failed jobs** to
reuse the successful build. For another hosting path, set `VITE_BASE_URL` before
building.

<br/>

## License (MIT)

> **Copyright © 2015 Maël Nison**
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

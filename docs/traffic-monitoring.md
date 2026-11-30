# Knowing when the code is used

Nothing is embedded in the apps to report back — that would quietly collect data
from anyone who installs them. Instead this relies on the traffic GitHub already
records for a repository you own, which is the clearest signal that someone has
pulled the code.

## Read it yourself anytime

On the repo, open **Insights → Traffic**. It shows, for the last 14 days:

- **Git clones** — total clones and unique cloners per day. A clone is anyone
  running `git clone` or `git pull`, so this is the "someone took the code" number.
- **Visitors** — page views and unique visitors (people browsing the code on the web).
- **Referring sites** — where visitors came from.
- **Popular content** — which files/paths were viewed most.

GitHub only keeps 14 days here, and some clones are your own: your machines, your
CI, and each Home Assistant update check all count as clones.

## Daily alert

`.github/workflows/traffic-alert.yml` runs once a day, reads the clone stats, and
opens a GitHub issue when the most recent complete day's unique cloners are well
above normal. GitHub emails you about new issues (per your notification settings),
so that issue is the alert. You can also run it on demand from the **Actions** tab.

### One-time setup

The traffic API needs a token with push/admin-read access, which the built-in
Actions token usually lacks. Create one and add it as a repository secret:

1. Create a token:
   - **Fine-grained PAT** (recommended): scope it to **this repository only**, with
     **Administration: Read-only** and **Issues: Read and write**.
   - or a **classic PAT** with the **repo** scope.
2. On the repo: **Settings → Secrets and variables → Actions → New repository secret**.
   Name it `TRAFFIC_TOKEN`, paste the token.

Until that secret exists the workflow opens a single issue reminding you to add it.

### Tuning

Edit the `env` block at the top of the workflow:

- `FLOOR` — ignore days at or below this many unique cloners (filters out your own
  clones, CI and Home Assistant update checks). Default `3`.
- `MULT` — alert when a day is at least this many times the recent median. Default `3`.

It alerts when a complete day's unique cloners exceed `max(FLOOR, median × MULT)`.

## A caveat worth keeping in mind

This tells you the repo was cloned, not who did it or what they did with it. It
cannot see a copy running on someone else's Home Assistant. The only way to know
that would be a phone-home beacon inside the apps, which would collect data from
people who installed them without their knowledge — not something to ship in a
public project. Clone traffic is the honest signal.

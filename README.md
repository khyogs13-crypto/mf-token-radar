# mf-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/khyogs13-crypto/mf-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/khyogs13-crypto/mf-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar: a dashboard that ranks the 198 protocols that record no token by what their launch would be worth, each with a concrete 8–12 week farm plan.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22, stdlib only) reads the sealed snapshot, computes the anchor as the median mcap/TVL of protocols whose token already trades, ranks every genuine pre-token protocol by `TVL × anchor × age × growth × breadth × category`, writes `board.json` and `data.js`, copies `dashboard/` and `screenshots/`, and writes `dossier.json` with the vendored `vendor/makefun-board.ts`. The dashboard is a static page with no network: search, category/chain filters, a watchlist toggle, four sorts and a detail view for every protocol.

---

<sub>Entered on [make.fun](https://make.fun/?ref=khyogs13&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

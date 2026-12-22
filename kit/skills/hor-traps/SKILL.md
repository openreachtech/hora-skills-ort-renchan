---
name: hor-traps
description: "A symptom index for a renchan backend: which skill to open when a request, a screen or a test run fails in a way that points at the application while the cause lies around it — the proxy, the environment file, the machine. Use before debugging application code, when a failure shows no error or only happens behind the proxy or in one environment. The cause and the fix belong to the skill each row names."
---

# Traps

**Read the symptom column before opening the application's code.** Each row is a failure whose
cause sits around the application rather than in it, so reading the code that seems to be failing
finds nothing wrong with it.

| Symptom | Open | Where |
| :-- | :-- | :-- |
| Sign-in looks like it worked, then the session is gone on the next request | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A GraphQL subscription never connects, and times out with no error | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A route answers locally and returns 404 behind the proxy | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A reload or a deep link returns 404, while clicking through from the first page works | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A large upload fails with 413, or a slow request with 504 while the application is still working | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A streamed response arrives all at once at the end | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| A per-client limit trips for everybody at once | `/hor-build-e2e-test-environment` | `edge-and-proxy.md` |
| Every screen shows the developer's own data instead of the seeded data | `/hor-build-e2e-test-environment` | `environment-and-ports.md` |
| A write succeeds, the screen never updates, and nothing errors | `/hor-build-e2e-test-environment` | `environment-and-ports.md` |
| The stack behaves as if the environment file said something else | `/hor-build-e2e-test-environment` | `environment-and-ports.md` |
| A service call fails deep inside on a value that reads as `null` | `/hor-build-e2e-test-environment` | `environment-and-ports.md` |
| A search result is missing a field the record holds | `/hor-build-e2e-test-environment` | `seed-data.md` |
| A test run that used to pass disappears with no stack trace | `/hor-backend-testing` | `running-tests.md` |

`Where` names the file under that skill's `references/`.

- **A match is where to look first, never the diagnosis.** One symptom can have a second cause, so
  confirm what the named file describes before changing anything.
- **No match means the index is silent, not that the application is at fault.** Debug as usual.

## The index holds no cause and no fix

**A row carries the symptom and the way to its owner, and nothing else.** The cause and the fix are
stated once, in the skill the row names. Copied here, they would go on reading as true after that
skill changed, and nothing would say they had not.

## Adding a row

**A row joins when a failure has cost somebody a run**, and only where the cause lies outside the
code that looked guilty. The rows above came from failures the named skills already described; a
row added later comes from a failure that was met.

1. Write the cause and the fix in the skill that owns them, unless they are there already.
2. Add the row here, worded as what was seen: the status, the screen, the silence. A symptom
   worded as its cause is found only by a reader who no longer needs it.

- **The table stays short enough to read whole.** It is read by somebody who does not know what to
  search for, so a row nobody has met costs every reader of the ones that were.

## What a review checks

- [ ] Does every row name a skill of this package, and a file that skill carries?
- [ ] Is every symptom worded as what was seen, with no cause in it?
- [ ] Does the skill a new row names state both the cause and the fix?

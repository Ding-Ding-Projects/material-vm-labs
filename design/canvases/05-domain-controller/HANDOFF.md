# Handoff: domain controller wizard canvas

Design for a beginner-friendly "Domain controller" wizard in the manager: one sheet with a
five-step indicator, Back and Next, that creates a Windows Server 2025 machine on the host-only
network and promotes it to a domain controller. It follows the calm look of `../04-manager-calm`.

## Boards

| Board | Size | Shows |
| --- | --- | --- |
| `DcIntro.dc.html` | 1280 x 900 | Step 1, what this makes, in plain words |
| `DcDomainName.dc.html` | 1280 x 900 | Step 2, domain name with live checks, suggestions and Advanced |
| `DcPassword.dc.html` | 1280 x 900 | Step 3, administrator password: type your own or make one |
| `DcMedia.dc.html` | 1280 x 900 | Step 4, evaluation download or own ISO, and edition |
| `DcReview.dc.html` | 1280 x 900 | Step 5, review with Change links |
| `DcRunning.dc.html` | 1280 x 900 | Progress, eight phases and live log |
| `DcDone.dc.html` | 1280 x 900 | Success and how to sign in |
| `DcFailed.dc.html` | 1280 x 900 | Failure at the exact phase, Retry and Open log |
| `DcDomainNamePhone.dc.html` | 390 x 844 | Step 2 at phone width |

Every board carries the whole working wizard, starting at its own step, so you can click through
from any board. Every board has Tweaks for seed (accent colour), dark and motion, and a sticky note
beside it in `canvas.json`. Motion (sheet entrance, step change, phase pulse, tick draw) stops when
the motion Tweak is off or the system asks for reduced motion.

## Not done here

- The boards need the canvas `support.js` at publish time; it is not in the repository.
- The boards use the system font fallback instead of a web font, so they load no network assets.
- Enter and Esc are shown in the footer but not wired inside the boards.
- "Show next phase" on the running board is a labelled design demo control.
- Nothing here is built in the manager yet.

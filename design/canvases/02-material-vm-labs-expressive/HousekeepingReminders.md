# Housekeeping reminders in the desktop companions

Use the [notification centre](Notifications.dc.html), [desktop settings](Settings.dc.html) and [phone settings](SettingsPhone.dc.html) references for the manager, build companion and documentation reader. This specification describes the intended interaction. Visual and runtime acceptance are pending.

## Reading and dismissing a reminder

Render the message in the shared notification area in normal document flow. Reserve room for the message and its actions. Allow the full text to wrap, including in bilingual mode. The current shared notification helper displays only the first line of the body in its toast. The reminder needs an actionable row that preserves both languages in full.

| Element | English | Cantonese |
| --- | --- | --- |
| Heading | Did you clean the mess yet? | 執咗啲嘢未？ |
| Body | Your brother's expectations are sky high. Even an atom growing wrong will start a war! | 你兄弟要求高到上天，連一粒原子生錯咗都會開戰！ |
| Actions | Cleaned · Remind me in 3 hours · Turn off | 執好咗 · 3 小時後再提我 · 關閉提醒 |
| Settings switch | Housekeeping reminders | 執拾提醒 |

Announce the text once through a polite live region. Keep buttons outside the live text in normal tab order. Leave focus and typing where they are when the message appears. Let the row leave automatically, pause expiry during keyboard interaction, and preserve access to its actions in the notification centre. Opening the centre is always the user's choice. Dismissal and **Cleaned** end this occurrence. **Turn off** updates the same persisted switch shown in Settings. Store delivery timing and preferences only. Never record who cleaned anything.

## Settings and timing

Place the default-on switch, interval, quiet hours and reset in the shared notification settings, searchable by their localized labels. Offer intervals of three hours or longer. Show the selected interval in the snooze label when it exceeds three hours. The first reminder becomes eligible three hours after first use by that person. Subsequent displays are separated by at least the configured interval. A snooze starts its interval when selected. One shared, atomic delivery decision per person prevents simultaneous windows from both rendering a reminder. Restarting preserves the first-use time, last delivery, snooze, interval and switch.

| Situation | Expected experience |
| --- | --- |
| Active and eligible | Show one compact row. Use the existing notification colours. An optional brief sweep becomes a still graphic with reduced motion. |
| Sounds muted | Same text and controls, silent. Leave host audio settings alone. |
| Quiet hours, do-not-disturb or low stimulation | Suppress the due occurrence. Do not queue it for the moment quiet hours end. |
| Warning, installation, presentation, full screen or recording | Wait until the interruption ends. Never display over it. |
| Restart, second window or return after sleep | Recheck the persisted schedule and current suppression state. At most one eligible occurrence appears after an absence. |
| School mode | Show the ordinary localized product copy. |
| Narrow width or enlarged text | Stack heading, body and wrapping actions in reading order. Keep each touch target at least 48 px. |

## Acceptance in the real companions

Check the desktop and phone reference layouts at 1440 and 360 CSS pixels, each supported native minimum, both themes, all three language modes and 100%, 125%, 150% and 200% scale. Verify text and actions remain reachable without covering other controls. With a controllable clock, exercise the first three-hour boundary, simultaneous windows, restart, overnight quiet hours and extended sleep. While typing, confirm the active element never changes and no dialog opens. Check the persisted switch, longer interval, snooze and sound settings after restart. Record the tested build and each outstanding state.

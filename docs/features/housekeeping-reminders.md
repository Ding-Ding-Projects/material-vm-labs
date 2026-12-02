# Set a housekeeping reminder

In the manager, documentation reader or build companion, open **Settings → Notifications and sounds → Housekeeping reminders**. Search for a setting in this group, turn reminders off or select a 3, 6, 12 or 24 hour interval. To skip a time of day, enter both quiet-hour times. A range can cross midnight. Do not disturb suppresses all due reminders until switched off.

The first reminder is due after three hours with default settings. All three companions share the schedule for the current operating-system user. The message reads “Did you clean the mess yet?” and “Your brother's expectations are sky high. Even an atom growing wrong will start a war!” Choose **Cleaned** or **Dismiss** to close it, **Remind me** to start a fresh interval, or **Turn off** to disable it. After the row leaves, the notification centre retains the latest occurrence and its actions.

The row is silent, remains in the document flow and never asks for focus. Its timer pauses while an action has keyboard focus. Use **Reset reminder settings** to restore the defaults. Delivery times and settings are stored locally. Choosing **Cleaned** records no household activity.

![A bilingual reminder with four actions and keyboard focus on Cleaned](../images/housekeeping-reminder.png)

This image shows the running build companion at source revision `df6710a`. The test profile was four hours old and the host-availability fixture reported idle. Across 48 combinations of 360 and 1440 CSS-pixel widths, three languages, two themes and four page zoom levels, all four actions fitted the row and retained at least 48 CSS pixels of height. Focus stayed on the selected action. The real host-availability check also deferred a due reminder when the desktop reported busy.

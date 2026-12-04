---
title: Connect iCloud Calendar
description: Link your Apple iCloud calendar with an app-specific password so your busy times block bookings.
order: 30
keywords: icloud, apple, iphone, mac, app-specific password, caldav
related: calendars/choose-calendars, calendars/sync-light, calendars/calendar-troubleshooting
---
If you keep your calendar on an iPhone or Mac, connect iCloud so guests can't book times you're busy.

## How it works
- Apple doesn't offer a sign-in button for calendars, so you give Hourhand your Apple ID email and an app-specific password. That password reaches your calendars only, and you can revoke it at Apple any time.
- Hourhand checks your iCloud calendars every 5 minutes for busy times.
- Hourhand keeps the password encrypted and only ever sends it to Apple.

## Set it up
1. Go to https://account.apple.com/account/manage and open **Sign-In and Security**, then **App-Specific Passwords**.
2. Make a new app-specific password and copy it.
3. In Hourhand, open [Calendars](/dashboard/calendars).
4. Press **Connect iCloud**.
5. Enter your **Apple ID email** and paste the **App-specific password**, then connect.
6. Check which calendars are ticked for conflicts. See [Choose which calendars to check](/help/calendars/choose-calendars).

## Change or remove it
Press **Disconnect** next to the iCloud account on the Calendars page. Apple has no way for Hourhand to cancel the password for you, so also delete the app-specific password at Apple.

## If something goes wrong
### "Apple didn't accept that Apple ID and app-specific password"
Check the email is your Apple ID and that you pasted the app-specific password, not your normal Apple password. If in doubt, make a new app-specific password and try again.

### "Couldn't reach iCloud just now"
Apple didn't answer. Wait a minute and try again.

### "That iCloud account has no calendars to connect"
The account has no calendars Hourhand can see. Open the Calendar app on your iPhone or Mac and check you're signed in to iCloud with calendars turned on.

### It shows Disconnected later
This usually means the app-specific password was deleted or your Apple ID password changed. Make a new app-specific password and connect again.

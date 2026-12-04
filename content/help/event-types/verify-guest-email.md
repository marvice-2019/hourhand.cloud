---
title: Check the guest's email before booking
description: Ask guests to enter a code from their inbox, so fake and mistyped bookings don't get through.
order: 110
keywords: verify, verification, email code, spam, fake bookings, typo, otp
related: event-types/require-approval, bookings/guest-booking-experience, event-types/booking-questions
---
When this is on, guests enter a 6-digit code that Hourhand emails them before their booking goes through. It stops fake bookings and mistyped addresses, so reminders reach the right person.

## How it works
After the guest fills in the form, Hourhand emails a 6-digit code to the address they gave. They enter it and press **Confirm and book**. The time is only booked once the code is right.

- A code works for 10 minutes.
- After 5 wrong tries the code ends, and the guest asks for a new one.
- The guest can press **Send a new code** or **Change email**.

## Set it up
1. Open **Event types** and press the event type.
2. On **Details**, tick **Check the guest's email before booking**.
3. Press **Save changes**.

## If something goes wrong
### A guest says the code never came
Ask them to check spam and promotions folders, and that the address is right. They can press **Change email** to fix a typo, or **Send a new code** after a minute.

### "That code has run out"
The guest presses **Send a new code**.

### "Too many codes asked for"
The guest has asked for many codes in a short time. They can try again in an hour.

---
title: WhatsApp campaigns
description: Send an offer or update to clients who agreed to hear from you, from your own WhatsApp Business number through WhatsApp's official Cloud API.
order: 60
keywords: whatsapp, campaign, broadcast, marketing, template, opt-in, stop, unsubscribe, meta, cloud api, business number
related: grow/whatsapp-send-buttons, grow/analytics, clients/client-list-and-notes
---
WhatsApp campaigns let you send one of your approved marketing messages to everyone on your WhatsApp list. Messages go out from your own WhatsApp Business number, through Meta's official WhatsApp Cloud API, and only to people who agreed to hear from you.

WhatsApp campaigns may not be available on every account yet.

## How it works
- **Your own number.** You connect your WhatsApp Business number from your own Meta account. Hourhand never sends marketing from its own number. Meta bills your Meta account for each message.
- **Opted-in people only.** Your list holds people you confirm agreed to get WhatsApp messages from you. You add them yourself.
- **Approved templates.** Each campaign uses a marketing template you created in Meta's WhatsApp Manager and Meta approved.
- **A daily cap.** Campaigns go out a few at a time, up to 250 messages a day.
- **Easy to stop.** When someone replies STOP, or presses Meta's Stop promotions button, they come off your list. Each person also has their own unsubscribe link you can put in a message. Anyone who opted out is skipped, and stays out even if you add them again.

## Before you start
The first time you open the **WhatsApp** page, you see **Before you start**. You send these messages from your own number, under WhatsApp's and Meta's rules. WhatsApp can limit, block or ban a number, for example when people report or block your messages. Hourhand doesn't control that, isn't responsible if your number is limited, blocked or banned, and can't get a number unblocked. Hourhand's Terms of Service say the same.

1. Open **WhatsApp** in the dashboard menu.
2. Read **Before you start** and tick the box.
3. Press **Agree and continue**.

> To keep your number safe, message only people who agreed to hear from you, give them an easy way to stop, and don't send too often.

## Connect your WhatsApp Business number
1. In Meta's developer dashboard, open your app, then **WhatsApp**, then **API Setup**.
2. Copy the **WhatsApp Business account ID**, the **Phone number ID**, a **Permanent access token** (from a system user, not the 24-hour test token) and the **App secret** (under **App settings**, then **Basic**).
3. On the Hourhand **WhatsApp** page, paste them under **Your WhatsApp Business number** and press **Connect number**.
4. Under **Opt-outs and delivery**, copy the **Callback URL** and **Verify token**.
5. In Meta's dashboard, open **WhatsApp**, then **Configuration**, enter the callback URL and verify token, and subscribe to messages.

Step 5 is what lets STOP replies take people off your list and shows you what was delivered. Don't skip it.

## Add people to your list
1. Under **Your list**, type one person per line: name, then phone. Use the country code, or a 10-digit Indian mobile.
2. Tick the box to confirm everyone agreed to get WhatsApp messages from you and that you can show how they agreed.
3. Press **Add to list**.

You can add up to 2,000 lines at a time, and your list holds up to 10,000 people. The page shows how many people are on your list and how many opted out.

## Send a campaign
1. Under **New campaign**, find the approved template you want and press **Use this**.
2. Fill in each value. Write `{name}` for each person's first name and `{unsubscribe}` for their own unsubscribe link.
3. Press **Send to**, followed by the number of people.

The campaign goes out over the next while. Under **Campaigns** you can follow how many were sent, delivered, read, failed, skipped and still waiting.

> Give each template a footer like "Reply STOP to opt out", or add Meta's Stop promotions button, when you create it in WhatsApp Manager.

## Disconnect your number
Press **Disconnect number**. Campaigns still sending stop. Your list and campaign history stay.

## If something goes wrong
### "Meta didn't accept those details"
Check both IDs, and that the token is a permanent one that can manage this number.

### "No approved marketing templates yet"
Create a template in Meta's WhatsApp Manager under the marketing category and wait for Meta to approve it. Only approved marketing templates show.

### "Meta didn't send your templates just now"
Meta didn't answer. Try again in a minute.

### "That template isn't approved for marketing any more"
Meta changed the template's status. Pick another, or fix it in WhatsApp Manager.

### "Tick the box to confirm that everyone agreed to hear from you"
You need to confirm consent each time you add people.

### "Your list is full"
Your list holds up to 10,000 people. People who opted out still count.

### STOP replies aren't removing people
Check step 5 of connecting: the callback URL and verify token must be saved in Meta's dashboard, and you must be subscribed to messages.

### Fewer messages went out than people on the list
People who opted out are skipped, and no more than 250 messages go out in any 24 hours. The rest keep going out after that, a few at a time.

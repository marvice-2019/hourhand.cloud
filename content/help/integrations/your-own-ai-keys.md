---
title: Use your own AI key
description: Add your own Claude or ChatGPT key so your session prep briefs are made with your account.
order: 40
keywords: ai key, claude, anthropic, chatgpt, openai, session prep, briefs, model
related: integrations/ai-assistant-connector, integrations/api-keys, account/settings
---
Session prep briefs normally use Hourhand's Claude account. If you'd rather use your own, add a Claude (Anthropic) or ChatGPT (OpenAI) key and your briefs are made with it, billed to your own account.

## How it works
- This is on the Solo and Duo plans.
- Hourhand checks the key before saving it, keeps it encrypted, and never shows it again, not even to the Hourhand team. You see only the provider and the last few characters.
- If you use an OpenAI key, you choose which model makes your briefs. Until you choose one, no briefs are made with that key.
- If the provider refuses the key or your account runs out of credit, no briefs are made with it and the page tells you.

## Set it up
1. Open [Integrations](/dashboard/integrations) and find **Your own AI key**.
2. Pick the **Provider**.
3. Paste the whole **API key** from your provider's account.
4. Press **Check and save**.
5. If you see **Model for your briefs**, pick one from **Choose a model** and press **Save model**.

## Change or remove it
Press **Remove key**. Your briefs use Hourhand's account again.

## If something goes wrong
### "The provider refused that key"
Copy the key again from your provider's account, making sure you have all of it.

### "Your account is out of credit"
Add credit with your AI provider, or remove the key so briefs use Hourhand's account again.

### "We couldn't reach the provider"
Wait a minute and try again.

### "Your own AI key is on the Solo and Duo plans"
Move to Solo or Duo on the [Plan](/dashboard/plan) page to use your own key.
